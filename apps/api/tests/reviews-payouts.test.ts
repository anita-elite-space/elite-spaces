// Completing bookings, reviews after completed bookings, and the weekly owner payout report.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSpace, createUser, get, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;
let completeBookings: () => Promise<number>;
let payoutsSvc: typeof import('../src/modules/payouts/service');
let purgeDueAccounts: () => Promise<number>;

before(async () => {
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
  ({ completeBookings } = await import('../src/jobs/completeBookings'));
  payoutsSvc = await import('../src/modules/payouts/service');
  ({ purgeDueAccounts } = await import('../src/modules/users/service'));
});
after(async () => {
  await ctx.close();
});

const ownerAuth = async (userId: number) => {
  const jwt = (await import('jsonwebtoken')).default;
  const { env } = await import('../src/config/env');
  return { authorization: `Bearer ${jwt.sign({ id: userId, role: 'owner' }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: 900 })}` };
};

/** A finished booking inserted directly (holds cannot be made in the past). Rs 600, commission 15%. */
async function pastBooking(spaceId: number, renterId: number, endsAt: Date, status = 'completed', amount = 60_000) {
  const publicId = crypto.randomUUID();
  const startsAt = new Date(endsAt.getTime() - 3_600_000);
  const [res] = (await ctx.db.execute(
    `INSERT INTO bookings (public_id, renter_id, space_id, starts_at, ends_at, duration_minutes, amount_paise, commission_paise, status)
     VALUES (?, ?, ?, ?, ?, 60, ?, ?, ?)`,
    [publicId, renterId, spaceId, startsAt, endsAt, amount, Math.floor((amount * 15) / 100), status],
  )) as any;
  return { id: Number(res.insertId), publicId };
}

describe('completing bookings', () => {
  test('confirmed bookings that have ended become completed; others are untouched', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const renter = await createUser(ctx);
    const ended = await pastBooking(space.id, renter.id, new Date(Date.now() - 60_000), 'confirmed');
    const future = await pastBooking(space.id, renter.id, new Date(Date.now() + 86_400_000), 'confirmed');
    const request = await pastBooking(space.id, renter.id, new Date(Date.now() - 60_000), 'awaiting_owner');
    assert.ok((await completeBookings()) >= 1);
    const status = async (id: number) => ((await ctx.db.query('SELECT status FROM bookings WHERE id = ?', [id])) as any)[0][0].status;
    assert.equal(await status(ended.id), 'completed');
    assert.equal(await status(future.id), 'confirmed');
    assert.equal(await status(request.id), 'awaiting_owner', 'only paid, confirmed bookings complete');
  });
});

describe('reviews', () => {
  test('one review per completed booking; first name only in public; contact details refused', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const renter = await createUser(ctx);
    await ctx.db.execute("UPDATE users SET name = 'Meera Kulkarni' WHERE id = ?", [renter.id]);
    const b = await pastBooking(space.id, renter.id, new Date(Date.now() - 3_600_000));

    const view = await get(ctx, `/api/bookings/${b.publicId}`, renter.auth);
    assert.equal(view.body.canReview, true);
    assert.equal((await post(ctx, '/api/reviews', { bookingId: b.publicId, rating: 6 }, renter.auth)).status, 400);
    const leak = await post(ctx, '/api/reviews', { bookingId: b.publicId, rating: 5, comment: 'Great! Call me on 9876543210' }, renter.auth);
    assert.equal(leak.body.error, 'contact_info');
    const stranger = await createUser(ctx);
    assert.equal((await post(ctx, '/api/reviews', { bookingId: b.publicId, rating: 5 }, stranger.auth)).status, 404);

    const ok = await post(ctx, '/api/reviews', { bookingId: b.publicId, rating: 4, comment: 'Lovely sprung floor, good mirrors.' }, renter.auth);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.firstName, 'Meera');
    assert.equal((await post(ctx, '/api/reviews', { bookingId: b.publicId, rating: 5 }, renter.auth)).body.error, 'already_reviewed');
    const after = await get(ctx, `/api/bookings/${b.publicId}`, renter.auth);
    assert.deepEqual([after.body.canReview, after.body.reviewRating], [false, 4]);

    const pub = await get(ctx, `/api/spaces/${space.slug}/reviews`);
    assert.equal(pub.status, 200);
    assert.deepEqual(pub.body.items.map((r: any) => [r.firstName, r.rating]), [['Meera', 4]]);
    assert.ok(!JSON.stringify(pub.body).includes('Kulkarni'), 'never the surname');
    const s = (await get(ctx, `/api/spaces/${space.slug}`)).body;
    assert.deepEqual([s.ratingAvg, s.ratingCount], [4, 1]);

    const ownerView = await get(ctx, '/api/owner/reviews', await ownerAuth(owner.id));
    assert.deepEqual(ownerView.body.items.map((r: any) => r.firstName), ['Meera']);
  });

  test('not yet completed, or too late: no review', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const renter = await createUser(ctx);
    const upcoming = await pastBooking(space.id, renter.id, new Date(Date.now() + 86_400_000), 'confirmed');
    assert.equal((await post(ctx, '/api/reviews', { bookingId: upcoming.publicId, rating: 5 }, renter.auth)).body.error, 'not_completed');
    const old = await pastBooking(space.id, renter.id, new Date(Date.now() - 31 * 86_400_000));
    assert.equal((await get(ctx, `/api/bookings/${old.publicId}`, renter.auth)).body.canReview, false);
    assert.equal((await post(ctx, '/api/reviews', { bookingId: old.publicId, rating: 5 }, renter.auth)).body.error, 'review_window_passed');
  });

  test('admins hide a review: it leaves the page and the average (audited); account deletion removes the comment', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const r1 = await createUser(ctx);
    const r2 = await createUser(ctx);
    await post(ctx, '/api/reviews', { bookingId: (await pastBooking(space.id, r1.id, new Date(Date.now() - 3_600_000))).publicId, rating: 5, comment: 'Brilliant' }, r1.auth);
    const bad = await post(ctx, '/api/reviews', { bookingId: (await pastBooking(space.id, r2.id, new Date(Date.now() - 3_600_000))).publicId, rating: 1, comment: 'Rude words here' }, r2.auth);

    const noPerm = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await post(ctx, `/api/admin/reviews/${bad.body.id}/hide`, { reason: 'Abusive' }, noPerm.auth)).status, 403);
    assert.equal((await post(ctx, `/api/admin/reviews/${bad.body.id}/hide`, { reason: 'Abusive language' }, admin.auth)).status, 200);
    const pub = await get(ctx, `/api/spaces/${space.slug}/reviews`);
    assert.deepEqual(pub.body.items.map((r: any) => r.rating), [5]);
    assert.deepEqual([(await get(ctx, `/api/spaces/${space.slug}`)).body.ratingAvg, (await get(ctx, `/api/spaces/${space.slug}`)).body.ratingCount], [5, 1]);
    const [[log]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'review_hide' AND entity_id = ?", [bad.body.id])) as any;
    assert.equal(Number(log.n), 1);

    await ctx.db.execute('UPDATE users SET deletion_requested_at = UTC_TIMESTAMP() - INTERVAL 15 DAY WHERE id = ?', [r1.id]);
    await purgeDueAccounts();
    const after = await get(ctx, `/api/spaces/${space.slug}/reviews`);
    assert.deepEqual(after.body.items.map((r: any) => [r.firstName, r.rating, r.comment]), [[null, 5, null]], 'stars stay, no name or comment');
  });
});

describe('weekly owner payouts', () => {
  test('net = gross - commission - studio-paid Razorpay fees; owners see only net and count', async () => {
    const week = payoutsSvc.lastWeekMonday();
    const inWeek = (dayOffset: number, hhmm = '18:00') => new Date(`${payoutsSvc.addDays(week, dayOffset)}T${hhmm}:00+05:30`);
    const a = await createUser(ctx, 'owner');
    const b = await createUser(ctx, 'owner');
    const spaceA = await createSpace(ctx, a.id);
    const spaceB = await createSpace(ctx, b.id);
    const renter = await createUser(ctx);
    await pastBooking(spaceA.id, renter.id, inWeek(0));
    await pastBooking(spaceA.id, renter.id, inWeek(6, '23:30'));
    await pastBooking(spaceA.id, renter.id, inWeek(7, '00:30')); // next week: not counted
    await pastBooking(spaceA.id, renter.id, inWeek(3), 'cancelled'); // cancelled: not counted
    await pastBooking(spaceB.id, renter.id, inWeek(2), 'completed', 100_000);
    // A refund this week whose Razorpay fee (Rs 14.16) is charged to studio A.
    const declined = await pastBooking(spaceA.id, renter.id, inWeek(1), 'refunded');
    const [pay] = (await ctx.db.execute(
      "INSERT INTO payments (booking_id, razorpay_order_id, razorpay_payment_id, amount_paise, fee_paise, status) VALUES (?, ?, ?, 60000, 1416, 'refunded')",
      [declined.id, `order_T${declined.id}`, `pay_T${declined.id}`],
    )) as any;
    await ctx.db.execute(
      "INSERT INTO refunds (payment_id, booking_id, amount_paise, fee_paise, fee_charged_to, requested_by, status, created_at) VALUES (?, ?, 60000, 1416, 'owner', 'owner', 'processed', ?)",
      [pay.insertId, declined.id, inWeek(1, '12:00')],
    );

    const res = await post(ctx, '/api/admin/payouts/calculate', { week }, admin.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const rowA = res.body.items.find((p: any) => p.owner.id === a.id);
    const rowB = res.body.items.find((p: any) => p.owner.id === b.id);
    assert.deepEqual([rowA.bookingCount, rowA.grossPaise, rowA.commissionPaise, rowA.feesPaise, rowA.netPaise], [2, 120_000, 18_000, 1416, 100_584]);
    assert.deepEqual([rowB.bookingCount, rowB.netPaise], [1, 85_000]);

    // Recalculating changes nothing; a paid week never changes.
    const again = await post(ctx, '/api/admin/payouts/calculate', { week }, admin.auth);
    assert.equal(again.body.items.find((p: any) => p.owner.id === a.id).netPaise, 100_584);
    assert.equal((await post(ctx, `/api/admin/payouts/${rowA.id}/paid`, { reference: 'x' }, admin.auth)).status, 400, 'reference required');
    const paid = await post(ctx, `/api/admin/payouts/${rowA.id}/paid`, { reference: 'UTR123456789' }, admin.auth);
    assert.deepEqual([paid.body.status, paid.body.bankReference], ['paid', 'UTR123456789']);
    assert.equal((await post(ctx, `/api/admin/payouts/${rowA.id}/paid`, { reference: 'UTR999999' }, admin.auth)).body.error, 'already_paid');
    await pastBooking(spaceA.id, renter.id, inWeek(4)); // a late change to the paid week
    const after = await post(ctx, '/api/admin/payouts/calculate', { week }, admin.auth);
    assert.equal(after.body.items.find((p: any) => p.owner.id === a.id).netPaise, 100_584, 'paid week unchanged');

    // Owners: only net payout and booking count.
    const mine = await get(ctx, '/api/owner/payouts', await ownerAuth(a.id));
    assert.deepEqual(Object.keys(mine.body.items[0]).sort(), ['bankReference', 'bookingCount', 'id', 'netPaise', 'paidAt', 'periodEnd', 'periodStart', 'status']);
    assert.ok(!JSON.stringify(mine.body).includes('120000'), 'never the gross (customer price)');

    // CSV for bank transfers.
    const csv = await fetch(`${ctx.baseUrl}/api/admin/payouts/export.csv?week=${week}`, { headers: admin.auth });
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    const text = await csv.text();
    assert.ok(text.includes('"1005.84"') && text.includes('"850.00"') && text.includes('"UTR123456789"'), text);
  });

  test('rules: whole finished weeks only, admins with the permission only', async () => {
    const thisMonday = payoutsSvc.mondayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()));
    assert.equal((await post(ctx, '/api/admin/payouts/calculate', { week: thisMonday }, admin.auth)).body.error, 'week_not_finished');
    assert.equal((await post(ctx, '/api/admin/payouts/calculate', { week: payoutsSvc.addDays(thisMonday, -6) }, admin.auth)).body.error, 'not_monday');
    const noPerm = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await get(ctx, '/api/admin/payouts', noPerm.auth)).status, 403);
    assert.equal(payoutsSvc.paiseToRupeesText(100_584), '1005.84');
    assert.equal(payoutsSvc.paiseToRupeesText(-1416), '-14.16');
  });
});
