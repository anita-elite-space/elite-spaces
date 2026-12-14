// Rescheduling a confirmed booking: 24 hours before, same price, within 7 days, at most twice; instant spaces move
// at once, owner-approval spaces wait for the owner; no double booking; old/new slots freed correctly.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let reschedule: typeof import('../src/modules/bookings/reschedule');

before(async () => {
  ctx = await startTestApp();
  reschedule = await import('../src/modules/bookings/reschedule');
});
after(async () => {
  await ctx.close();
});

/** A paid, confirmed booking (hold + simulated payment) on an instant-booking space. */
async function confirmedBooking(spaceId: number, renter: { auth: Record<string, string> }, date: string, time: string, minutes = 60) {
  const held = await post(ctx, '/api/bookings/hold', { spaceId, startsAt: istIso(date, time), durationMinutes: minutes, acceptDamageTerms: true }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth)).status, 200);
  return held.body.id as string;
}
const slotsOf = async (publicId: string) =>
  (((await ctx.db.query('SELECT bs.slot_start FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id WHERE b.public_id = ? ORDER BY bs.slot_start', [publicId])) as any)[0] as { slot_start: Date }[])
    .map((r) => r.slot_start.toISOString());

describe('rescheduling', () => {
  test('instant space: moves at once (old time freed, new time taken), at most twice; owner sees first name and code only', async () => {
    const owner = await createUser(ctx, 'owner');
    const renter = await createUser(ctx);
    await ctx.db.execute("UPDATE users SET name = 'Priya Sharma', email = NULL WHERE id = ?", [renter.id]);
    const space = await createSpace(ctx, owner.id);
    const id = await confirmedBooking(space.id, renter, futureDate(5), '10:00');

    let view = (await get(ctx, `/api/bookings/${id}`, renter.auth)).body;
    assert.deepEqual([view.reschedule.canReschedule, view.reschedule.remaining, view.reschedule.pending], [true, 2, null]);

    const opts = await get(ctx, `/api/bookings/${id}/reschedule-options?date=${futureDate(6)}`, renter.auth);
    assert.equal(opts.status, 200, JSON.stringify(opts.body));
    assert.ok(opts.body.slots.some((s: { startsAt: string }) => s.startsAt === istIso(futureDate(6), '12:00')));

    const moved = await post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(6), '12:00') }, renter.auth);
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(moved.body.status, 'moved');
    assert.equal(moved.body.booking.startsAt, istIso(futureDate(6), '12:00'));
    assert.equal(moved.body.booking.reschedule.remaining, 1);
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(6), '12:00'), istIso(futureDate(6), '12:30')]);

    // The old time is free for someone else.
    const other = await createUser(ctx);
    assert.equal((await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(5), '10:00'), durationMinutes: 60, acceptDamageTerms: true }, other.auth)).status, 201);

    const bell = (await get(ctx, '/api/notifications', owner.auth)).body.items.find((n: { title: string }) => n.title === 'Booking moved');
    assert.ok(bell, 'owner told');
    assert.match(bell.body, /Priya moved booking ES-/);
    assert.ok(!bell.body.includes('Sharma'));

    assert.equal((await post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(7), '12:00') }, renter.auth)).body.status, 'moved');
    const third = await post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(8), '12:00') }, renter.auth);
    assert.equal(third.body.error, 'cannot_reschedule', 'at most twice');
    view = (await get(ctx, `/api/bookings/${id}`, renter.auth)).body;
    assert.equal(view.reschedule.canReschedule, false);
  });

  test('rules: 24 hours, 7-day window, same price, taken slots, other customers', async () => {
    const owner = await createUser(ctx, 'owner');
    const renter = await createUser(ctx);
    const space = await createSpace(ctx, owner.id);
    const id = await confirmedBooking(space.id, renter, futureDate(5), '10:00');
    const move = (date: string, time: string, who = renter) => post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(date, time) }, who.auth);

    assert.equal((await move(futureDate(0), '23:30')).body.error, 'too_soon');
    assert.equal((await move(futureDate(13), '10:00')).body.error, 'outside_window');
    assert.equal((await move(futureDate(5), '10:00')).body.error, 'same_time');
    assert.equal((await move(futureDate(6), '23:00')).body.error, 'outside_opening_hours');
    const stranger = await createUser(ctx);
    assert.equal((await move(futureDate(6), '12:00', stranger)).status, 404);

    // Taken by someone else: refused, nothing changes.
    const other = await createUser(ctx);
    await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(6), '15:00'), durationMinutes: 60, acceptDamageTerms: true }, other.auth);
    assert.equal((await move(futureDate(6), '15:00')).body.error, 'slot_taken');
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(5), '10:00'), istIso(futureDate(5), '10:30')]);

    // A dearer time (evening price) is not offered and is refused.
    // (Weekend too, so the test does not depend on the day of the week.)
    await ctx.db.execute("INSERT INTO space_prices (space_id, slot, price_paise) VALUES (?, 'evening', 90000), (?, 'weekend', 90000)", [space.id, space.id]);
    assert.equal((await move(futureDate(6), '18:00')).body.error, 'different_price');
    const opts = await get(ctx, `/api/bookings/${id}/reschedule-options?date=${futureDate(6)}`, renter.auth);
    assert.ok(!opts.body.slots.some((s: { startsAt: string }) => s.startsAt === istIso(futureDate(6), '18:00')));

    // Less than 24 hours before the booking: no more changes.
    await ctx.db.execute('UPDATE bookings SET starts_at = UTC_TIMESTAMP() + INTERVAL 10 HOUR WHERE public_id = ?', [id]);
    assert.equal((await move(futureDate(6), '12:00')).body.error, 'cannot_reschedule');
  });

  test('owner-approval space: new time held until the owner approves, declines or does not answer', async () => {
    const owner = await createUser(ctx, 'owner');
    const renter = await createUser(ctx);
    const space = await createSpace(ctx, owner.id);
    const id = await confirmedBooking(space.id, renter, futureDate(5), '10:00');
    await ctx.db.execute('UPDATE spaces SET instant_book = 0 WHERE id = ?', [space.id]);
    const ask = (time: string) => post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(6), time) }, renter.auth);
    const requestId = async () => (await get(ctx, `/api/bookings/${id}`, renter.auth)).body.reschedule.pending?.id as number;

    // Ask: the booking keeps its time; the new time is held for it.
    const asked = await ask('12:00');
    assert.equal(asked.body.status, 'pending');
    assert.equal(asked.body.booking.startsAt, istIso(futureDate(5), '10:00'));
    assert.equal(asked.body.booking.reschedule.pending.newStartsAt, istIso(futureDate(6), '12:00'));
    const other = await createUser(ctx);
    assert.equal((await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(6), '12:00'), durationMinutes: 60, acceptDamageTerms: true }, other.auth)).status, 409, 'held for the request');
    assert.equal((await ask('14:00')).body.error, 'cannot_reschedule', 'one request at a time');
    const requests = (await get(ctx, '/api/owner/booking-list?tab=requests', owner.auth)).body.items;
    assert.ok(requests.some((b: { id: string; reschedule: { pending: unknown } }) => b.id === id && b.reschedule.pending), 'in the owner Requests tab');

    // Owner declines: old time stays, new time freed, no move counted.
    const otherOwner = await createUser(ctx, 'owner');
    assert.equal((await post(ctx, `/api/owner/reschedules/${await requestId()}/decline`, {}, otherOwner.auth)).status, 404);
    assert.equal((await post(ctx, `/api/owner/reschedules/${await requestId()}/decline`, { reason: 'Floor polishing that day' }, owner.auth)).status, 204);
    let view = (await get(ctx, `/api/bookings/${id}`, renter.auth)).body;
    assert.equal(view.startsAt, istIso(futureDate(5), '10:00'));
    assert.deepEqual([view.reschedule.remaining, view.reschedule.pending], [2, null]);
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(5), '10:00'), istIso(futureDate(5), '10:30')]);

    // No answer in time: declined automatically.
    await ask('14:00');
    await ctx.db.execute("UPDATE booking_reschedules SET respond_by = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE status = 'pending'");
    assert.ok((await reschedule.expireRescheduleRequests()) >= 1);
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(5), '10:00'), istIso(futureDate(5), '10:30')]);

    // The customer withdraws a request.
    await ask('16:00');
    assert.equal((await post(ctx, `/api/bookings/${id}/reschedule/cancel`, {}, renter.auth)).status, 200);
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(5), '10:00'), istIso(futureDate(5), '10:30')]);

    // Overlapping move (10:30 instead of 10:00) approved: only the new time remains.
    await post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(5), '10:30') }, renter.auth);
    assert.equal((await post(ctx, `/api/owner/reschedules/${await requestId()}/approve`, {}, owner.auth)).status, 204);
    view = (await get(ctx, `/api/bookings/${id}`, renter.auth)).body;
    assert.equal(view.startsAt, istIso(futureDate(5), '10:30'));
    assert.equal(view.reschedule.remaining, 1);
    assert.deepEqual(await slotsOf(id), [istIso(futureDate(5), '10:30'), istIso(futureDate(5), '11:00')]);
    const bell = (await get(ctx, '/api/notifications', renter.auth)).body.items.map((n: { title: string }) => n.title);
    assert.ok(bell.includes('Your booking was moved'));
    assert.ok(bell.includes('Reschedule not possible'));
  });
});
