// "Space not ready / not clean" reports: window, photos, privacy, owner reply, decisions, payouts and strikes.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, testJpeg, type TestContext } from './helpers';

let ctx: TestContext;
let processRefunds: () => Promise<unknown>;
let payouts: typeof import('../src/modules/payouts/service');
before(async () => {
  ctx = await startTestApp();
  ({ processRefunds } = await import('../src/modules/payments/service'));
  payouts = await import('../src/modules/payouts/service');
});
after(async () => {
  await ctx.close();
});

type Auth = Record<string, string>;
let day = 3;

/** A paid, confirmed Rs 600 booking moved to start `startsInMinutes` from now (so it can be reported). */
async function booking(opts: { startsInMinutes?: number; owner?: { id: number; auth: Auth }; spaceId?: number } = {}) {
  const owner = opts.owner ?? (await createUser(ctx, 'owner'));
  const spaceId = opts.spaceId ?? (await createSpace(ctx, owner.id, { name: 'Dispute Space' })).id;
  const renter = await createUser(ctx);
  await ctx.db.execute("UPDATE users SET name = 'Neha Customer' WHERE id = ?", [renter.id]);
  const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth)).status, 200);
  const mins = opts.startsInMinutes ?? 5;
  await ctx.db.execute(
    'UPDATE bookings SET starts_at = UTC_TIMESTAMP() + INTERVAL ? MINUTE, ends_at = UTC_TIMESTAMP() + INTERVAL ? MINUTE WHERE public_id = ?',
    [mins, mins + 60, held.body.id],
  );
  return { owner, spaceId, renter, id: held.body.id as string };
}

async function report(bookingId: string, auth: Auth, fields: Record<string, string>, photos: number) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (let i = 0; i < photos; i++) form.append('photos', new Blob([await testJpeg()], { type: 'image/jpeg' }), `p${i}.jpg`);
  const res = await fetch(`${ctx.baseUrl}/api/bookings/${bookingId}/dispute`, { method: 'POST', body: form, headers: auth });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

async function reply(disputeId: number, auth: Auth, text: string) {
  const form = new FormData();
  form.append('reply', text);
  const res = await fetch(`${ctx.baseUrl}/api/owner/disputes/${disputeId}/reply`, { method: 'POST', body: form, headers: auth });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

describe('space not ready reports', () => {
  test('only the customer, inside the window, with photos, once; owners see no amounts; one owner reply', async () => {
    const admin = await createUser(ctx, 'admin');
    const b = await booking();
    const stranger = await createUser(ctx);
    assert.equal((await report(b.id, stranger.auth, { issue: 'not_clean' }, 1)).status, 404);
    assert.equal((await report(b.id, b.renter.auth, { issue: 'not_clean' }, 0)).body.error, 'photos_required');
    assert.equal((await report(b.id, b.renter.auth, { issue: 'dirty' }, 1)).status, 400);
    const view = await get(ctx, `/api/bookings/${b.id}`, b.renter.auth);
    assert.equal(view.body.canReportIssue, true);
    const made = await report(b.id, b.renter.auth, { issue: 'not_clean', note: 'Floor was dusty and bins full' }, 2);
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const id = made.body.id;
    assert.equal((await report(b.id, b.renter.auth, { issue: 'other' }, 1)).body.error, 'already_reported');
    assert.deepEqual((await get(ctx, `/api/bookings/${b.id}`, b.renter.auth)).body.dispute, { id, status: 'open' });

    // The owner sees first name and code only, no amounts; photos are viewable by the owner, not by strangers.
    const ownerAuth = b.owner.auth;
    const ownerView = await get(ctx, `/api/disputes/${id}`, ownerAuth);
    assert.equal(ownerView.status, 200);
    assert.equal(ownerView.body.customerFirstName, 'Neha');
    assert.equal(ownerView.body.amountPaise, undefined);
    assert.ok(!JSON.stringify(ownerView.body).includes('Customer'), 'no surname');
    assert.equal(ownerView.body.files.length, 2);
    const photo = await fetch(`${ctx.baseUrl}/api/disputes/${id}/files/${ownerView.body.files[0].id}`, { headers: ownerAuth });
    assert.equal(photo.status, 200);
    assert.equal((await fetch(`${ctx.baseUrl}/api/disputes/${id}/files/${ownerView.body.files[0].id}`, { headers: stranger.auth })).status, 404);
    assert.ok((await get(ctx, '/api/notifications', ownerAuth)).body.items.some((n: { title: string }) => n.title === 'A customer reported a problem'));
    assert.ok((await get(ctx, '/api/notifications', admin.auth)).body.items.some((n: { title: string }) => n.title === 'New report: space not ready'));

    assert.equal((await reply(id, ownerAuth, 'It was cleaned at 9:45; photo attached')).status, 200);
    assert.equal((await reply(id, ownerAuth, 'Again')).body.error, 'already_replied');
    const other = await createUser(ctx, 'owner');
    assert.equal((await reply(id, other.auth, 'Not mine')).status, 404);

    // Outside the window (starts in 2 hours): no report.
    const later = await booking({ startsInMinutes: 120 });
    assert.equal((await get(ctx, `/api/bookings/${later.id}`, later.renter.auth)).body.canReportIssue, false);
    assert.equal((await report(later.id, later.renter.auth, { issue: 'not_clean' }, 1)).body.error, 'outside_report_window');
  });

  test('admin decisions: uphold = full refund and nothing to the owner; partial; reject; needs payments.manage', async () => {
    const admin = await createUser(ctx, 'admin');
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    const decide = (id: number, body: object, auth: Auth = admin.auth) => post(ctx, `/api/admin/disputes/${id}/decide`, body, auth);

    const a = await booking();
    const da = (await report(a.id, a.renter.auth, { issue: 'previous_group' }, 1)).body.id;
    assert.equal((await decide(da, { decision: 'uphold', note: 'Photos show the room was occupied' }, reviewer.auth)).status, 403);
    assert.equal((await decide(da, { decision: 'uphold' })).status, 400, 'a reason is required');
    const up = await decide(da, { decision: 'uphold', note: 'Photos show the room was occupied' });
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.equal(up.body.status, 'upheld');
    assert.equal(up.body.refundPaise, 60_000);
    const [[ra]] = (await ctx.db.query('SELECT r.amount_paise, r.fee_charged_to, b.status FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE b.public_id = ?', [a.id])) as any;
    assert.deepEqual([Number(ra.amount_paise), ra.fee_charged_to, ra.status], [60_000, 'owner', 'cancelled']);
    assert.equal((await decide(da, { decision: 'reject', note: 'again' })).body.error, 'dispute_closed');
    await processRefunds();

    const p = await booking();
    const dp = (await report(p.id, p.renter.auth, { issue: 'not_clean' }, 1)).body.id;
    assert.equal((await decide(dp, { decision: 'partial', refundPaise: 60_000, note: 'x x x' })).body.error, 'bad_refund');
    const part = await decide(dp, { decision: 'partial', refundPaise: 20_000, note: 'Cleaned 20 minutes late' });
    assert.equal(part.body.status, 'partial');
    const [[rp]] = (await ctx.db.query('SELECT b.commission_paise, r.amount_paise FROM bookings b JOIN refunds r ON r.booking_id = b.id WHERE b.public_id = ?', [p.id])) as any;
    assert.equal(Number(rp.amount_paise), 20_000);
    assert.equal(Number(rp.commission_paise), 6_000, '15% of the Rs 400 the customer kept paying');

    const r = await booking();
    const dr = (await report(r.id, r.renter.auth, { issue: 'equipment' }, 1)).body.id;
    const rej = await decide(dr, { decision: 'reject', note: 'The equipment was working in the owner photos' });
    assert.equal(rej.body.status, 'rejected');
    const [[rr]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE b.public_id = ?', [r.id])) as any;
    assert.equal(Number(rr.n), 0);
    const told = (await get(ctx, '/api/notifications', r.renter.auth)).body.items;
    assert.ok(told.some((n: { title: string }) => n.title.startsWith('Your report on ES-')));
  });

  test('open reports hold the booking out of payouts; decided ones are paid in the week of the decision', async () => {
    const admin = await createUser(ctx, 'admin');
    const b = await booking();
    const id = (await report(b.id, b.renter.auth, { issue: 'not_clean' }, 1)).body.id;
    // The booking took place last week and is completed.
    const lastMonday = payouts.lastWeekMonday();
    await ctx.db.execute(
      `UPDATE bookings SET status = 'completed', starts_at = ?, ends_at = ? WHERE public_id = ?`,
      [new Date(`${lastMonday}T10:00:00+05:30`), new Date(`${lastMonday}T11:00:00+05:30`), b.id],
    );
    const weekOf = async () => (await payouts.calculateWeek(lastMonday, admin.id)).find((p) => p.owner.id === b.owner.id);
    assert.equal(await weekOf(), undefined, 'open report: not paid');
    await post(ctx, `/api/admin/disputes/${id}/decide`, { decision: 'reject', note: 'Photos show a clean room' }, admin.auth);
    assert.equal(await weekOf(), undefined, 'decided this week: paid with this week, not last week');
    await ctx.db.execute('UPDATE booking_disputes SET decided_at = ? WHERE id = ?', [new Date(`${lastMonday}T12:00:00+05:30`), id]);
    const paid = await weekOf();
    assert.ok(paid);
    assert.equal(paid!.netPaise, 60_000 - 9_000);
  });

  test('3 upheld reports in 90 days suspend a live space', async () => {
    const admin = await createUser(ctx, 'admin');
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    for (let i = 0; i < 3; i++) {
      const b = await booking({ owner, spaceId: space.id });
      const id = (await report(b.id, b.renter.auth, { issue: 'not_clean' }, 1)).body.id;
      assert.equal((await post(ctx, `/api/admin/disputes/${id}/decide`, { decision: 'uphold', note: 'Not cleaned' }, admin.auth)).status, 200);
    }
    const [[s]] = (await ctx.db.query('SELECT status, review_note FROM spaces WHERE id = ?', [space.id])) as any;
    assert.equal(s.status, 'suspended');
    assert.match(s.review_note, /3 customer reports/);
  });
});
