// Razorpay payments and refunds (fake Razorpay: no keys, no real money).
// Rules: paid only on a signed webhook; repeats ignored; money in paise; Razorpay's fee is taken off the
// customer's own-cancellation refund or charged to the studio when it is not the customer's fault.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';
import { customerRefund, refundPercent } from '../src/utils/refundPolicy';

let ctx: TestContext;
let gw: import('../src/integrations/razorpay').FakeGateway;
let sign: (body: string) => string;
let processRefunds: () => Promise<{ created: number; sent: number; failed: number }>;
let admin: Awaited<ReturnType<typeof createUser>>;

const FEE_600 = 1416; // fake Razorpay fee on Rs 600: 2% + 18% GST = 2.36%

before(async () => {
  ctx = await startTestApp();
  const rzp = await import('../src/integrations/razorpay');
  gw = rzp.gateway as typeof gw;
  assert.equal(gw.isFake, true, 'tests run without Razorpay keys');
  sign = (body) => rzp.signWebhook(body);
  ({ processRefunds } = await import('../src/modules/payments/service'));
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

let day = 10;
/** A verified Rs 600/hour studio and a fresh customer holding 1 hour on it (a new day each time). */
async function heldBooking(opts: { instant?: boolean; policy?: 'flexible' | 'moderate' | 'strict'; daysAhead?: number } = {}) {
  const owner = await createUser(ctx, 'owner');
  const space = await createSpace(ctx, owner.id);
  await ctx.db.execute('UPDATE spaces SET instant_book = ?, cancellation_policy = ? WHERE id = ?', [opts.instant === false ? 0 : 1, opts.policy ?? 'moderate', space.id]);
  const renter = await createUser(ctx);
  const startsAt = istIso(futureDate(opts.daysAhead ?? day++), '10:00');
  const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt, durationMinutes: 60 }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  return { owner, space, renter, id: held.body.id as string, startsAt };
}

async function webhook(body: object, opts: { signature?: string; eventId?: string } = {}) {
  const raw = JSON.stringify(body);
  const res = await fetch(`${ctx.baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': opts.signature ?? sign(raw), ...(opts.eventId ? { 'x-razorpay-event-id': opts.eventId } : {}) },
    body: raw,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

/** The customer opens checkout and the fake Razorpay captures the payment; returns the webhook body sent. */
async function pay(b: Awaited<ReturnType<typeof heldBooking>>, eventId = `evt_${Math.random().toString(36).slice(2)}`) {
  const order = await post(ctx, '/api/payments/order', { bookingId: b.id }, b.renter.auth);
  assert.equal(order.status, 200, JSON.stringify(order.body));
  const payment = gw.pay(order.body.orderId);
  const body = { event: 'payment.captured', payload: { payment: { entity: { id: payment.id, order_id: order.body.orderId, amount: payment.amountPaise, fee: payment.feePaise, method: 'upi', status: 'captured' } } } };
  const res = await webhook(body, { eventId });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { body, eventId, paymentId: payment.id };
}

const booking = async (b: { id: string; renter: { auth: Record<string, string> } }) => (await get(ctx, `/api/bookings/${b.id}`, b.renter.auth)).body;

describe('refund rules', () => {
  const start = new Date('2026-12-20T10:00:00Z');
  const at = (hoursBefore: number) => new Date(start.getTime() - hoursBefore * 3_600_000);
  test('flexible: full refund up to 24 hours before', () => {
    assert.equal(refundPercent('flexible', start, at(24)), 100);
    assert.equal(refundPercent('flexible', start, at(23.9)), 0);
  });
  test('moderate: full up to 48 hours, half up to 24 hours', () => {
    assert.equal(refundPercent('moderate', start, at(48)), 100);
    assert.equal(refundPercent('moderate', start, at(47.9)), 50);
    assert.equal(refundPercent('moderate', start, at(24)), 50);
    assert.equal(refundPercent('moderate', start, at(23.9)), 0);
  });
  test('strict: full refund up to 7 days before', () => {
    assert.equal(refundPercent('strict', start, at(168)), 100);
    assert.equal(refundPercent('strict', start, at(167)), 0);
    assert.equal(refundPercent('strict', start, at(-1)), 0, 'after the start: nothing');
  });
  test("the fee is taken off the customer's refund, in whole paise, never below zero", () => {
    assert.equal(customerRefund(60_000, 100, FEE_600), 58_584);
    assert.equal(customerRefund(60_000, 50, FEE_600), 28_584);
    assert.equal(customerRefund(60_001, 50, 0), 30_000, 'rounds down to whole paise');
    assert.equal(customerRefund(1_000, 100, 5_000), 0);
    assert.equal(customerRefund(60_000, 0, FEE_600), 0);
  });
});

describe('paying for a booking', () => {
  test('checkout order, signed webhook confirms an instant booking; repeats are ignored', async () => {
    const b = await heldBooking();
    const first = await post(ctx, '/api/payments/order', { bookingId: b.id }, b.renter.auth);
    const again = await post(ctx, '/api/payments/order', { bookingId: b.id }, b.renter.auth);
    assert.equal(again.body.orderId, first.body.orderId, 'pressing Pay twice reuses the order');
    assert.equal(first.body.amountPaise, 60_000);
    assert.equal(first.body.isFake, true);
    assert.equal((await booking(b)).status, 'held', 'not paid until the webhook says so');

    const sent = await pay(b);
    const after = await booking(b);
    assert.equal(after.status, 'confirmed');
    assert.ok(after.paidAt);
    const [[p]] = (await ctx.db.query('SELECT status, fee_paise FROM payments WHERE razorpay_payment_id = ?', [sent.paymentId])) as any;
    assert.deepEqual([p.status, Number(p.fee_paise)], ['paid', FEE_600]);

    const repeat = await webhook(sent.body, { eventId: sent.eventId });
    assert.equal(repeat.body.result, 'ignored');
    const sameEventNewId = await webhook(sent.body, { eventId: 'evt_other' });
    assert.equal(sameEventNewId.body.result, 'processed');
    assert.equal((await booking(b)).status, 'confirmed', 'a repeated payment changes nothing');
  });

  test('a bad signature is refused and changes nothing', async () => {
    const b = await heldBooking();
    const order = await post(ctx, '/api/payments/order', { bookingId: b.id }, b.renter.auth);
    const payment = gw.pay(order.body.orderId);
    const body = { event: 'payment.captured', payload: { payment: { entity: { id: payment.id, order_id: order.body.orderId, amount: 60_000, fee: 1, status: 'captured' } } } };
    assert.equal((await webhook(body, { signature: 'a'.repeat(64) })).status, 400);
    assert.equal((await webhook(body, { signature: 'not-hex' })).status, 400);
    assert.equal((await booking(b)).status, 'held');
  });

  test('a studio that approves each booking gets a request with a deadline', async () => {
    const b = await heldBooking({ instant: false });
    await pay(b);
    const [[row]] = (await ctx.db.query('SELECT status, owner_respond_by FROM bookings WHERE public_id = ?', [b.id])) as any;
    assert.equal(row.status, 'awaiting_owner');
    assert.ok(row.owner_respond_by);
  });

  test('only the customer can open checkout, and only while the hold lasts', async () => {
    const b = await heldBooking();
    const stranger = await createUser(ctx);
    assert.equal((await post(ctx, '/api/payments/order', { bookingId: b.id }, stranger.auth)).status, 404);
    await ctx.db.execute("UPDATE bookings SET hold_expires_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE public_id = ?", [b.id]);
    assert.equal((await post(ctx, '/api/payments/order', { bookingId: b.id }, b.renter.auth)).body.error, 'not_payable');
  });

  test('paid after the hold ended: kept if the time is still free, otherwise a full refund charged to the studio', async () => {
    const free = await heldBooking();
    const order = await post(ctx, '/api/payments/order', { bookingId: free.id }, free.renter.auth);
    await ctx.db.execute("UPDATE bookings SET status = 'cancelled', cancelled_by = 'system', cancel_reason = 'hold_expired' WHERE public_id = ?", [free.id]);
    await ctx.db.execute('DELETE s FROM booking_slots s JOIN bookings b ON b.id = s.booking_id WHERE b.public_id = ?', [free.id]);
    const p1 = gw.pay(order.body.orderId);
    await webhook({ event: 'payment.captured', payload: { payment: { entity: { id: p1.id, order_id: order.body.orderId, amount: 60_000, fee: FEE_600, status: 'captured' } } } });
    assert.equal((await booking(free)).status, 'confirmed', 'time still free: booking kept');

    const taken = await heldBooking();
    const order2 = await post(ctx, '/api/payments/order', { bookingId: taken.id }, taken.renter.auth);
    await ctx.db.execute("UPDATE bookings SET status = 'cancelled', cancelled_by = 'system', cancel_reason = 'hold_expired' WHERE public_id = ?", [taken.id]);
    await ctx.db.execute('DELETE s FROM booking_slots s JOIN bookings b ON b.id = s.booking_id WHERE b.public_id = ?', [taken.id]);
    const someoneElse = await createUser(ctx);
    assert.equal((await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: taken.space.id, startsAt: taken.startsAt, durationMinutes: 60 }, someoneElse.auth)).status, 201);
    const p2 = gw.pay(order2.body.orderId);
    await webhook({ event: 'payment.captured', payload: { payment: { entity: { id: p2.id, order_id: order2.body.orderId, amount: 60_000, fee: FEE_600, status: 'captured' } } } });
    const view = await booking(taken);
    assert.equal(view.status, 'cancelled');
    assert.deepEqual([view.refund.amountPaise, view.refund.feeChargedTo], [60_000, 'owner'], 'customer gets everything back');
  });
});

describe('cancelling and refunds', () => {
  test('the customer sees the refund first, then cancels; the fee is taken off; the job sends it once', async () => {
    const b = await heldBooking({ policy: 'moderate', daysAhead: 30 });
    await pay(b);
    const preview = await get(ctx, `/api/bookings/${b.id}/cancel-preview`, b.renter.auth);
    assert.deepEqual(
      [preview.body.canCancel, preview.body.refundPercent, preview.body.feePaise, preview.body.refundPaise],
      [true, 100, FEE_600, 60_000 - FEE_600],
    );
    const wrong = await post(ctx, `/api/bookings/${b.id}/cancel`, { expectedRefundPaise: 60_000 }, b.renter.auth);
    assert.equal(wrong.body.error, 'refund_changed');

    const done = await post(ctx, `/api/bookings/${b.id}/cancel`, { expectedRefundPaise: preview.body.refundPaise }, b.renter.auth);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.status, 'cancelled');
    assert.deepEqual([done.body.refund.amountPaise, done.body.refund.feeChargedTo, done.body.refund.status], [58_584, 'customer', 'pending']);

    await processRefunds();
    await processRefunds();
    const after = await booking(b);
    assert.equal(after.status, 'refunded');
    assert.equal(after.refund.status, 'processed');
    const [[p]] = (await ctx.db.query('SELECT razorpay_payment_id FROM payments WHERE booking_id = (SELECT id FROM bookings WHERE public_id = ?)', [b.id])) as any;
    assert.equal((await gw.listRefunds(p.razorpay_payment_id)).length, 1, 'refunded exactly once');
    assert.equal((await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: b.space.id, startsAt: b.startsAt, durationMinutes: 60 }, (await createUser(ctx)).auth)).status, 201, 'the time is free again');
  });

  test('too late for any refund: the booking can still be cancelled, with nothing back', async () => {
    const b = await heldBooking({ policy: 'strict', daysAhead: 2 });
    await pay(b);
    const preview = await get(ctx, `/api/bookings/${b.id}/cancel-preview`, b.renter.auth);
    assert.deepEqual([preview.body.refundPercent, preview.body.refundPaise], [0, 0]);
    const done = await post(ctx, `/api/bookings/${b.id}/cancel`, { expectedRefundPaise: 0 }, b.renter.auth);
    assert.equal(done.body.status, 'cancelled');
    assert.equal(done.body.refund, null);
  });

  test('declined by the studio: full refund, the fee is charged to the studio; Razorpay down is retried safely', async () => {
    const b = await heldBooking({ instant: false });
    await pay(b);
    const login = await post(ctx, '/api/owner/onboard', { name: 'Studio Owner' }, b.owner.auth);
    const ownerAuth = { authorization: `Bearer ${login.body.accessToken}` };
    assert.equal((await post(ctx, `/api/owner/bookings/${b.id}/decline`, { reason: 'Closed for repairs' }, ownerAuth)).status, 200);

    gw.failNextRefunds = 1;
    const run1 = await processRefunds();
    assert.equal(run1.failed, 1);
    const [[r1]] = (await ctx.db.query('SELECT status, attempts, last_error, amount_paise, fee_charged_to FROM refunds WHERE booking_id = (SELECT id FROM bookings WHERE public_id = ?)', [b.id])) as any;
    assert.deepEqual([r1.status, Number(r1.attempts), Number(r1.amount_paise), r1.fee_charged_to], ['pending', 1, 60_000, 'owner']);
    assert.ok(r1.last_error);

    await processRefunds();
    const after = await booking(b);
    assert.equal(after.status, 'refunded');
    const owner = await get(ctx, '/api/owner/booking-list?tab=cancelled', ownerAuth);
    const raw = JSON.stringify(owner.body);
    assert.ok(!raw.includes('60000') && !raw.includes('amountPaise') && !raw.includes('"refund"'), 'owners still see no money');
  });

  test('admins find a booking by code and cancel it with a partial refund', async () => {
    const b = await heldBooking({ daysAhead: 40 });
    await pay(b);
    const code = (await booking(b)).code;
    const found = await get(ctx, `/api/admin/bookings?q=${code}`, admin.auth);
    assert.deepEqual(found.body.items.map((x: { id: string }) => x.id), [b.id]);
    assert.match(found.body.items[0].customer.phone, /^\+91\d{10}$/);
    assert.equal(found.body.items[0].payment.status, 'paid');

    const noPerm = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await get(ctx, '/api/admin/bookings', noPerm.auth)).status, 403);

    const res = await post(ctx, `/api/admin/bookings/${b.id}/cancel`, { reason: 'Studio flooded', feeChargedTo: 'owner', refundPaise: 30_000 }, admin.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.refund.amountPaise, res.body.refund.feeChargedTo], [30_000, 'owner']);
    const again = await post(ctx, `/api/admin/bookings/${b.id}/cancel`, { reason: 'Twice', feeChargedTo: 'owner' }, admin.auth);
    assert.equal(again.status, 409);
    const [[log]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'booking_admin_cancel' AND actor_id = ?", [admin.id])) as any;
    assert.equal(Number(log.n), 1);
  });

  test('simulate payment (development, fake Razorpay) works only for my own booking', async () => {
    const b = await heldBooking();
    const stranger = await createUser(ctx);
    assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: b.id }, stranger.auth)).status, 404);
    const res = await post(ctx, '/api/payments/simulate', { bookingId: b.id }, b.renter.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await booking(b)).status, 'confirmed');
  });
});
