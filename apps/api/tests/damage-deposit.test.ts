// Refundable deposit and damage claims. Owner -> Elite Spaces -> customer: the customer only sees what our team
// forwards; the owner never sees the customer's reply; no contact details either way.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, testJpeg, type TestContext } from './helpers';

let ctx: TestContext;
let processRefunds: () => Promise<unknown>;
before(async () => {
  ctx = await startTestApp();
  ({ processRefunds } = await import('../src/modules/payments/service'));
});
after(async () => {
  await ctx.close();
});

type Auth = Record<string, string>;
let day = 3;
const FEE_TOTAL = 3776; // fake Razorpay 2.36% of Rs 1,600 (Rs 600 + Rs 1,000 deposit)
const DEPOSIT_FEE = 2360; // its share on the deposit
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

/** Paid Rs 600 booking on a space with a Rs 1,000 deposit. */
async function paid(opts: { owner?: { id: number; auth: Auth }; spaceId?: number } = {}) {
  const owner = opts.owner ?? (await createUser(ctx, 'owner'));
  const spaceId = opts.spaceId ?? (await createSpace(ctx, owner.id, { depositPaise: 100_000 })).id;
  const renter = await createUser(ctx);
  const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  assert.equal(held.body.depositPaise, 100_000);
  const order = await post(ctx, '/api/payments/order', { bookingId: held.body.id }, renter.auth);
  assert.equal(order.body.amountPaise, 160_000, 'price + deposit in one payment');
  assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth)).status, 200);
  return { owner, spaceId, renter, id: held.body.id as string };
}
/** Moves a booking so it ended `hoursAgo` hours ago, completed. */
const endedAgo = (id: string, hoursAgo: number) =>
  ctx.db.execute("UPDATE bookings SET status = 'completed', starts_at = UTC_TIMESTAMP() - INTERVAL ? MINUTE, ends_at = UTC_TIMESTAMP() - INTERVAL ? MINUTE WHERE public_id = ?",
    [hoursAgo * 60 + 60, hoursAgo * 60, id]);
const depositRefund = async (id: string) =>
  ((await ctx.db.query("SELECT r.amount_paise, r.status FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE b.public_id = ? AND r.purpose = 'deposit'", [id])) as any)[0][0];

async function multipart(path: string, auth: Auth, fields: Record<string, string>, photos: number, extra: Record<string, Buffer> = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (let i = 0; i < photos; i++) form.append('photos', new Blob([await testJpeg()], { type: 'image/jpeg' }), `p${i}.jpg`);
  for (const [k, v] of Object.entries(extra)) form.append(k, new Blob([v], { type: 'image/jpeg' }), `${k}.jpg`);
  const res = await fetch(`${ctx.baseUrl}${path}`, { method: 'POST', body: form, headers: auth });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}
const ownerAuth = async (id: number) => {
  const { env } = await import('../src/config/env');
  const jwt = (await import('jsonwebtoken')).default;
  return bearer(jwt.sign({ id, role: 'owner' }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: 900 }));
};

describe('refundable deposit', () => {
  test('cancelling refunds the deposit at once (minus its fee share); no damage = refunded 48 h after the end', async () => {
    const a = await paid();
    const preview = await get(ctx, `/api/bookings/${a.id}/cancel-preview`, a.renter.auth);
    assert.equal(preview.body.depositRefundPaise, 100_000 - DEPOSIT_FEE);
    assert.equal(preview.body.feePaise, FEE_TOTAL - DEPOSIT_FEE, 'the price refund only bears its own share of the fee');
    assert.equal((await post(ctx, `/api/bookings/${a.id}/cancel`, { expectedRefundPaise: preview.body.refundPaise }, a.renter.auth)).status, 200);
    await processRefunds();
    assert.deepEqual(await depositRefund(a.id), { amount_paise: 100_000 - DEPOSIT_FEE, status: 'processed' });

    const b = await paid();
    await endedAgo(b.id, 2);
    await processRefunds();
    assert.equal(await depositRefund(b.id), undefined, 'held for 48 hours after the end');
    assert.equal((await get(ctx, `/api/bookings/${b.id}`, b.renter.auth)).body.deposit.status, 'held');
    await endedAgo(b.id, 49);
    await processRefunds();
    assert.equal((await depositRefund(b.id)).amount_paise, 100_000 - DEPOSIT_FEE);
    const owned = await get(ctx, '/api/owner/booking-list?tab=past', await ownerAuth(b.owner.id));
    assert.ok(!JSON.stringify(owned.body).includes('deposit'), 'owners never see the deposit');
  });
});

describe('damage claims (through Elite Spaces only)', () => {
  test('report -> screened -> forwarded with chosen photos -> customer disputes -> liable, taken from the deposit', async () => {
    const admin = await createUser(ctx, 'admin');
    const a = await paid();
    await endedAgo(a.id, 1);
    const oAuth = await ownerAuth(a.owner.id);
    const report = (fields: Record<string, string>, photos: number) => multipart(`/api/owner/bookings/${a.id}/damage`, oAuth, fields, photos);
    assert.equal((await report({ description: 'Mic stand broken, call me on 9876543210', amountRupees: '1200' }, 1)).body.error, 'contact_info');
    assert.equal((await report({ description: 'Mic stand broken during the booking', amountRupees: '30000' }, 1)).body.error, 'bad_amount');
    assert.equal((await report({ description: 'Mic stand broken during the booking', amountRupees: '1200' }, 0)).body.error, 'photos_required');
    const made = await report({ description: 'Mic stand broken during the booking, owner private notes here', amountRupees: '1200' }, 2);
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const id = made.body.id;

    // Nothing reaches the customer before our team screens it.
    assert.equal((await get(ctx, `/api/damage/${id}`, a.renter.auth)).status, 404);
    assert.equal((await get(ctx, `/api/bookings/${a.id}`, a.renter.auth)).body.damageClaimId, null);
    await processRefunds();
    assert.equal(await depositRefund(a.id), undefined, 'the deposit is held while the claim is open');

    const detail = await get(ctx, `/api/admin/damage/${id}`, admin.auth);
    const [first, second] = detail.body.adminFiles;
    const fwd = (body: object) => post(ctx, `/api/admin/damage/${id}/forward`, body, admin.auth);
    assert.equal((await fwd({ message: 'Reach the owner on owner@example.com about this', sharedFileIds: [] })).body.error, 'contact_info');
    assert.equal((await fwd({ message: 'The space reports a broken mic stand after your booking. Amount claimed: Rs 1,200.', sharedFileIds: [first.id] })).status, 200);

    const cust = await get(ctx, `/api/damage/${id}`, a.renter.auth);
    assert.equal(cust.status, 200);
    assert.equal(cust.body.files.length, 1, 'only the photo our team chose');
    assert.ok(!JSON.stringify(cust.body).includes('owner private notes'), "the owner's own words never reach the customer");
    assert.equal((await fetch(`${ctx.baseUrl}/api/damage/${id}/files/${second.id}`, { headers: a.renter.auth })).status, 404);
    assert.equal((await fetch(`${ctx.baseUrl}/api/damage/${id}/files/${first.id}`, { headers: a.renter.auth })).status, 200);

    const reply = await multipart(`/api/damage/${id}/respond`, a.renter.auth, { response: 'dispute', note: 'It was already wobbly when we arrived' }, 1);
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    const ownerView = await get(ctx, `/api/owner/damage/${id}`, oAuth);
    assert.ok(!JSON.stringify(ownerView.body).includes('wobbly'), 'owners never see the customer reply');

    const decided = await post(ctx, `/api/admin/damage/${id}/decide`, { liable: true, amountPaise: 50_000, note: 'Photos show new damage' }, admin.auth);
    assert.equal(decided.status, 200, JSON.stringify(decided.body));
    assert.equal(decided.body.status, 'paid', 'fully covered by the deposit');
    await processRefunds();
    assert.equal((await depositRefund(a.id)).amount_paise, 100_000 - 50_000 - DEPOSIT_FEE, 'the rest of the deposit comes back');
  });

  test('damage above the deposit: payment link for the rest; no new bookings until paid', async () => {
    const admin = await createUser(ctx, 'admin');
    const a = await paid();
    await endedAgo(a.id, 3);
    const id = (await multipart(`/api/owner/bookings/${a.id}/damage`, await ownerAuth(a.owner.id), { description: 'Speaker damaged beyond repair', amountRupees: '2000' }, 1)).body.id;
    await post(ctx, `/api/admin/damage/${id}/forward`, { message: 'The space reports a damaged speaker after your booking.', sharedFileIds: [] }, admin.auth);
    const decided = await post(ctx, `/api/admin/damage/${id}/decide`, { liable: true, amountPaise: 200_000, note: 'Speaker damaged' }, admin.auth);
    assert.equal(decided.body.status, 'liable');
    const cust = await get(ctx, `/api/damage/${id}`, a.renter.auth);
    assert.ok(cust.body.paymentLinkUrl);
    const space2 = await createSpace(ctx, a.owner.id);
    const blocked = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space2.id, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, a.renter.auth);
    assert.equal(blocked.body.error, 'damage_unpaid');
    assert.equal((await post(ctx, `/api/damage/${id}/simulate-pay`, {}, a.renter.auth)).body.status, 'paid');
    const ok = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space2.id, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, a.renter.auth);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  test('rejected at screening: the customer never sees it; outside the 24 h window; check-in photos window; damage terms required', async () => {
    const admin = await createUser(ctx, 'admin');
    const a = await paid();
    await endedAgo(a.id, 1);
    const id = (await multipart(`/api/owner/bookings/${a.id}/damage`, await ownerAuth(a.owner.id), { description: 'Small scratch on the wall', amountRupees: '500' }, 1)).body.id;
    assert.equal((await post(ctx, `/api/admin/damage/${id}/reject`, { note: 'Normal wear and tear' }, admin.auth)).body.status, 'rejected');
    assert.equal((await get(ctx, `/api/damage/${id}`, a.renter.auth)).status, 404);

    const late = await paid();
    await endedAgo(late.id, 25);
    assert.equal((await multipart(`/api/owner/bookings/${late.id}/damage`, await ownerAuth(late.owner.id), { description: 'Found damage the next day', amountRupees: '500' }, 1)).body.error, 'outside_report_window');

    const now = await paid();
    await ctx.db.execute('UPDATE bookings SET starts_at = UTC_TIMESTAMP() - INTERVAL 5 MINUTE, ends_at = UTC_TIMESTAMP() + INTERVAL 55 MINUTE WHERE public_id = ?', [now.id]);
    assert.equal((await get(ctx, `/api/bookings/${now.id}`, now.renter.auth)).body.canAddCheckinPhotos, true);
    assert.equal((await multipart(`/api/bookings/${now.id}/checkin`, now.renter.auth, {}, 2)).status, 201);
    assert.equal((await multipart(`/api/bookings/${late.id}/checkin`, late.renter.auth, {}, 1)).body.error, 'outside_checkin_window');

    const renter = await createUser(ctx);
    const space = await createSpace(ctx, (await createUser(ctx, 'owner')).id);
    assert.equal((await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, renter.auth)).status, 400, 'damage terms must be accepted');
  });
});
