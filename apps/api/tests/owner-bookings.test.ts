// Owner dashboard: booking requests (approve / decline / automatic decline), tabs and the overview.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let autoDeclineOverdue: () => Promise<number>;
let ownerRespondBy: (startsAt: Date, now?: Date) => Date;

before(async () => {
  ctx = await startTestApp();
  ({ autoDeclineOverdue, ownerRespondBy } = await import('../src/modules/owner/service'));
});
after(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function newOwner(name = 'Studio Owner') {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name }, user.auth);
  assert.equal(res.status, 200);
  return { id: user.id, auth: bearer(res.body.accessToken) };
}

/**
 * A paid booking waiting for the owner. Payments are not built yet, so the test moves a hold to
 * 'awaiting_owner' the way the payment webhook will.
 */
async function request(spaceId: number, daysAhead: number, hhmm: string, respondInMinutes = 600) {
  const renter = await createUser(ctx, 'renter');
  await ctx.db.execute("UPDATE users SET name = 'Asha Customer' WHERE id = ?", [renter.id]);
  const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId, startsAt: istIso(futureDate(daysAhead), hhmm), durationMinutes: 60 }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  await ctx.db.execute(
    "UPDATE bookings SET status = 'awaiting_owner', hold_expires_at = NULL, owner_respond_by = UTC_TIMESTAMP() + INTERVAL ? MINUTE WHERE public_id = ?",
    [respondInMinutes, held.body.id],
  );
  return { renter, id: held.body.id as string, startsAt: istIso(futureDate(daysAhead), hhmm) };
}

async function slotsOf(publicId: string): Promise<number> {
  const [rows] = (await ctx.db.query(
    'SELECT COUNT(*) AS n FROM booking_slots s JOIN bookings b ON b.id = s.booking_id WHERE b.public_id = ?',
    [publicId],
  )) as any;
  return Number(rows[0].n);
}

describe('booking requests', () => {
  test('the owner sees a request with first name and code only (no phone, no amount), and approves it', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const r = await request(space.id, 5, '10:00');

    const list = await get(ctx, '/api/owner/booking-list?tab=requests', owner.auth);
    assert.equal(list.status, 200);
    const item = list.body.items.find((b: { id: string }) => b.id === r.id);
    assert.ok(item);
    assert.deepEqual(item.renter, { firstName: 'Asha' }, 'first name only');
    assert.match(item.code, /^ES-[0-9A-F]{6}$/);
    assert.equal(item.amountPaise, undefined, 'owners never see what the customer paid');
    const raw = JSON.stringify(list.body);
    assert.ok(!raw.includes('+91') && !raw.includes('Customer') && !raw.includes('amountPaise'), 'no phone, surname or amounts anywhere');
    assert.ok(item.respondBy);

    const ok = await post(ctx, `/api/owner/bookings/${r.id}/approve`, {}, owner.auth);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'confirmed');
    assert.equal(ok.body.respondBy, null);
    assert.equal(await slotsOf(r.id), 2, 'the time stays booked');
    assert.equal((await post(ctx, `/api/owner/bookings/${r.id}/approve`, {}, owner.auth)).body.error, 'not_awaiting_owner');

    const upcoming = await get(ctx, '/api/owner/booking-list?tab=upcoming', owner.auth);
    assert.ok(upcoming.body.items.some((b: { id: string }) => b.id === r.id));
    const [audits] = (await ctx.db.query("SELECT action FROM audit_log WHERE action = 'owner_booking_approve' AND actor_id = ?", [owner.id])) as any;
    assert.equal(audits.length, 1);
  });

  test('declining frees the time, marks a refund as due and needs a reason', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const r = await request(space.id, 6, '11:00');
    assert.equal((await post(ctx, `/api/owner/bookings/${r.id}/decline`, {}, owner.auth)).status, 400, 'reason required');

    const res = await post(ctx, `/api/owner/bookings/${r.id}/decline`, { reason: 'Studio closed for repairs' }, owner.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, 'cancelled');
    assert.equal(res.body.cancelledBy, 'owner');
    assert.equal(res.body.refundDue, true);
    assert.equal(await slotsOf(r.id), 0);

    // The slot can be booked again.
    const again = await createUser(ctx, 'renter');
    assert.equal((await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: r.startsAt, durationMinutes: 60 }, again.auth)).status, 201);

    const cancelled = await get(ctx, '/api/owner/booking-list?tab=cancelled', owner.auth);
    assert.ok(cancelled.body.items.some((b: { id: string }) => b.id === r.id));
  });

  test("owners cannot see or answer another owner's requests", async () => {
    const owner = await newOwner();
    const other = await newOwner('Other Owner');
    const space = await createSpace(ctx, owner.id);
    const r = await request(space.id, 7, '12:00');
    assert.equal((await post(ctx, `/api/owner/bookings/${r.id}/approve`, {}, other.auth)).status, 404);
    assert.equal((await post(ctx, `/api/owner/bookings/${r.id}/decline`, { reason: 'Not mine' }, other.auth)).status, 404);
    assert.ok(!(await get(ctx, '/api/owner/booking-list?tab=requests', other.auth)).body.items.some((b: { id: string }) => b.id === r.id));
    assert.equal((await post(ctx, `/api/owner/bookings/${r.id}/approve`, {}, r.renter.auth)).status, 403, 'customers are not owners');
    assert.equal((await post(ctx, '/api/owner/bookings/not-a-uuid/approve', {}, owner.auth)).status, 404);
  });

  test('requests not answered in time are declined automatically and marked for refund', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const late = await request(space.id, 8, '09:00', -1);
    const fresh = await request(space.id, 8, '15:00', 600);
    assert.equal((await post(ctx, `/api/owner/bookings/${late.id}/approve`, {}, owner.auth)).body.error, 'response_deadline_passed');

    assert.ok((await autoDeclineOverdue()) >= 1);
    const [[row]] = (await ctx.db.query('SELECT status, cancelled_by, refund_due FROM bookings WHERE public_id = ?', [late.id])) as any;
    assert.deepEqual([row.status, row.cancelled_by, Number(row.refund_due)], ['cancelled', 'system', 1]);
    assert.equal(await slotsOf(late.id), 0);
    const [[still]] = (await ctx.db.query('SELECT status FROM bookings WHERE public_id = ?', [fresh.id])) as any;
    assert.equal(still.status, 'awaiting_owner', 'requests still in time are untouched');
  });

  test('the answer deadline is 24 hours, but at least 2 hours before the start', () => {
    const now = new Date('2026-12-12T06:00:00Z');
    assert.equal(ownerRespondBy(new Date('2026-12-20T06:00:00Z'), now).toISOString(), '2026-12-13T06:00:00.000Z');
    assert.equal(ownerRespondBy(new Date('2026-12-12T12:00:00Z'), now).toISOString(), '2026-12-12T10:00:00.000Z');
    // Starting within 2 hours: due at once (the job declines it straight away).
    assert.equal(ownerRespondBy(new Date('2026-12-12T07:00:00Z'), now).toISOString(), now.toISOString());
  });
});

describe('owner overview', () => {
  test('shows requests, today, the next 7 days and my studios only', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id, { name: 'Overview Studio' });
    await createSpace(ctx, (await newOwner('Someone else')).id, { name: 'Not Mine Studio' });
    const r = await request(space.id, 3, '10:00');
    const confirmed = await request(space.id, 2, '18:00');
    await post(ctx, `/api/owner/bookings/${confirmed.id}/approve`, {}, owner.auth);

    const res = await get(ctx, '/api/owner/summary', owner.auth);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.requests.map((b: { id: string }) => b.id), [r.id]);
    assert.equal(res.body.next7Days, 1);
    assert.deepEqual(res.body.studios.map((s: { name: string }) => s.name), ['Overview Studio']);
    assert.equal((await get(ctx, '/api/owner/summary', r.renter.auth)).status, 403);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes('+91') && !raw.includes('amountPaise') && !raw.includes('pricePerHourPaise'), 'overview has no contact details or money');
  });
});
