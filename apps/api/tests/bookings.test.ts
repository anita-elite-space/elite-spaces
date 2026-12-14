import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let owner: Awaited<ReturnType<typeof createUser>>;
let renter: Awaited<ReturnType<typeof createUser>>;
let space: { id: number };

before(async () => {
  ctx = await startTestApp();
  owner = await createUser(ctx, 'owner');
});
after(async () => {
  await ctx.close();
});
// Fresh renter and space per test, so holds and the per-user hold limit never leak between tests.
beforeEach(async () => {
  renter = await createUser(ctx, 'renter');
  space = await createSpace(ctx, owner.id, { pricePerHourPaise: 60_000, minBookingMinutes: 60 });
});

let day = 1;
/** A different future date for each call, so tests never collide on the same slot. */
const nextDate = () => futureDate((day++ % 50) + 1);

const hold = (auth: Record<string, string>, body: Record<string, unknown>) => post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, ...body }, auth);
const slotCount = async (bookingPublicId: string) => {
  const [[row]] = (await ctx.db.query(
    'SELECT COUNT(*) AS n FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id WHERE b.public_id = ?',
    [bookingPublicId],
  )) as any;
  return Number(row.n);
};

describe('POST /api/bookings/hold', () => {
  test('creates a 10-minute hold priced in paise and owns one slot per 30 minutes', async () => {
    const date = nextDate();
    const res = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 90 });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'held');
    assert.equal(res.body.amountPaise, 90_000); // 600 rupees/hour x 1.5 hours
    assert.equal(res.body.startsAt, istIso(date, '10:00'));
    assert.equal(res.body.endsAt, istIso(date, '11:30'));
    assert.match(res.body.id, /^[0-9a-f-]{36}$/);
    const holdMs = new Date(res.body.holdExpiresAt).getTime() - Date.now();
    assert.ok(holdMs > 9 * 60_000 && holdMs <= 10 * 60_000, 'hold lasts ~10 minutes');
    assert.equal(await slotCount(res.body.id), 3);

    const [[row]] = (await ctx.db.query('SELECT commission_paise FROM bookings WHERE public_id = ?', [res.body.id])) as any;
    assert.equal(row.commission_paise, 13_500); // 15%
  });

  test('an overlapping hold is rejected with 409 slot_taken', async () => {
    const date = nextDate();
    const other = await createUser(ctx);
    assert.equal((await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 120 })).status, 201);
    const res = await hold(other.auth, { spaceId: space.id, startsAt: istIso(date, '11:30'), durationMinutes: 60 });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'slot_taken');
  });

  test('back-to-back bookings are allowed when there is no buffer', async () => {
    const date = nextDate();
    const other = await createUser(ctx);
    assert.equal((await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 })).status, 201);
    assert.equal((await hold(other.auth, { spaceId: space.id, startsAt: istIso(date, '11:00'), durationMinutes: 60 })).status, 201);
  });

  test("the space's buffer time after a booking is protected", async () => {
    const buffered = await createSpace(ctx, owner.id, { bufferMinutes: 30 });
    const date = nextDate();
    const other = await createUser(ctx);
    assert.equal((await hold(renter.auth, { spaceId: buffered.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 })).status, 201);
    assert.equal((await hold(other.auth, { spaceId: buffered.id, startsAt: istIso(date, '11:00'), durationMinutes: 60 })).status, 409);
    assert.equal((await hold(other.auth, { spaceId: buffered.id, startsAt: istIso(date, '11:30'), durationMinutes: 60 })).status, 201);
  });

  test('10 renters racing for the same slot: exactly one wins, nine get 409', async () => {
    const date = nextDate();
    const renters = await Promise.all(Array.from({ length: 10 }, () => createUser(ctx)));
    const results = await Promise.all(
      renters.map((r) => hold(r.auth, { spaceId: space.id, startsAt: istIso(date, '18:00'), durationMinutes: 60 })),
    );
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409, 409, 409, 409, 409, 409, 409, 409, 409]);
    const [[row]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM booking_slots WHERE space_id = ? AND slot_start = ?', [
      space.id, new Date(istIso(date, '18:00')),
    ])) as any;
    assert.equal(Number(row.n), 1);
  });

  test('rejects times outside opening hours, in the past, misaligned, too long or too far ahead', async () => {
    const date = nextDate();
    const cases: Array<[Record<string, unknown>, number, string?]> = [
      [{ startsAt: istIso(date, '21:30'), durationMinutes: 60 }, 400, 'outside_opening_hours'], // closes 22:00
      [{ startsAt: istIso(date, '06:30'), durationMinutes: 60 }, 400, 'outside_opening_hours'], // opens 07:00
      [{ startsAt: istIso(futureDate(-1), '10:00'), durationMinutes: 60 }, 400, 'start_in_past'],
      [{ startsAt: istIso(date, '10:15'), durationMinutes: 60 }, 400, 'invalid_start'],
      [{ startsAt: istIso(date, '10:00'), durationMinutes: 45 }, 400, 'validation'],
      [{ startsAt: istIso(date, '10:00'), durationMinutes: 30 }, 400, 'below_minimum'], // space minimum is 60
      [{ startsAt: istIso(date, '10:00'), durationMinutes: 13 * 60 }, 400, 'validation'],
      [{ startsAt: istIso(futureDate(61), '10:00'), durationMinutes: 60 }, 400, 'too_far_ahead'],
      [{ startsAt: 'tomorrow at 10', durationMinutes: 60 }, 400, 'validation'],
    ];
    for (const [body, status, code] of cases) {
      const res = await hold(renter.auth, { spaceId: space.id, ...body });
      assert.equal(res.status, status, JSON.stringify(body));
      if (code) assert.equal(res.body.error, code, JSON.stringify(body));
    }
  });

  test('accepts a start time written with the +05:30 offset', async () => {
    const date = nextDate();
    const res = await hold(renter.auth, { spaceId: space.id, startsAt: `${date}T10:00:00+05:30`, durationMinutes: 60 });
    assert.equal(res.status, 201);
    assert.equal(res.body.startsAt, istIso(date, '10:00'));
  });

  test('owner blocks, unverified spaces and own spaces cannot be booked', async () => {
    const date = nextDate();
    await ctx.db.execute('INSERT INTO availability_blocks (space_id, starts_at, ends_at) VALUES (?, ?, ?)', [
      space.id, new Date(istIso(date, '12:00')), new Date(istIso(date, '14:00')),
    ]);
    assert.equal((await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '13:00'), durationMinutes: 60 })).status, 409);

    const pending = await createSpace(ctx, owner.id, { status: 'pending_review' });
    assert.equal((await hold(renter.auth, { spaceId: pending.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 })).status, 404);

    const own = await hold(owner.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    assert.equal(own.status, 403);
    assert.equal(own.body.error, 'own_space');
  });

  test('a user can hold at most 3 bookings at once', async () => {
    const date = nextDate();
    for (const t of ['08:00', '10:00', '12:00']) {
      assert.equal((await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, t), durationMinutes: 60 })).status, 201);
    }
    const res = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '14:00'), durationMinutes: 60 });
    assert.equal(res.status, 429);
    assert.equal(res.body.error, 'too_many_holds');
  });

  test('requires sign-in', async () => {
    const res = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(nextDate(), '10:00'), durationMinutes: 60 });
    assert.equal(res.status, 401);
  });
});

describe('hold expiry', () => {
  test('an expired hold frees its slots for the next renter immediately (before the job runs)', async () => {
    const date = nextDate();
    const first = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    await ctx.db.execute('UPDATE bookings SET hold_expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE public_id = ?', [first.body.id]);

    const other = await createUser(ctx);
    const second = await hold(other.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    assert.equal(second.status, 201);

    const old = await get(ctx, `/api/bookings/${first.body.id}`, renter.auth);
    assert.equal(old.body.status, 'cancelled');
    assert.equal(await slotCount(first.body.id), 0);
  });

  test('the expireHolds job cancels expired holds and deletes their slots', async () => {
    const { expireHolds } = await import('../src/jobs/expireHolds');
    const date = nextDate();
    const expired = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    const active = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '12:00'), durationMinutes: 60 });
    await ctx.db.execute('UPDATE bookings SET hold_expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE public_id = ?', [expired.body.id]);

    assert.ok((await expireHolds()) >= 1);
    const [[row]] = (await ctx.db.query('SELECT status, cancelled_by FROM bookings WHERE public_id = ?', [expired.body.id])) as any;
    assert.deepEqual({ ...row }, { status: 'cancelled', cancelled_by: 'system' });
    assert.equal(await slotCount(expired.body.id), 0);
    assert.equal(await slotCount(active.body.id), 2);
  });
});

describe('reading and cancelling bookings', () => {
  test('GET /mine returns only my bookings', async () => {
    const date = nextDate();
    const other = await createUser(ctx);
    const mine = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    await hold(other.auth, { spaceId: space.id, startsAt: istIso(date, '12:00'), durationMinutes: 60 });
    const res = await get(ctx, '/api/bookings/mine', renter.auth);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items.map((b: any) => b.id), [mine.body.id]);
  });

  test("another renter cannot see my booking (404); owners use the owner endpoints instead", async () => {
    const mine = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(nextDate(), '10:00'), durationMinutes: 60 });
    const stranger = await createUser(ctx);
    const otherOwner = await createUser(ctx, 'owner');
    assert.equal((await get(ctx, `/api/bookings/${mine.body.id}`, stranger.auth)).status, 404);
    assert.equal((await get(ctx, `/api/bookings/${mine.body.id}`, otherOwner.auth)).status, 404);
    assert.equal((await get(ctx, `/api/bookings/${mine.body.id}`, owner.auth)).status, 404, 'no amounts or customer details for owners here');
    assert.match(mine.body.code, /^ES-[0-9A-F]{6}$/, 'the customer gets a booking code');
    assert.equal((await get(ctx, '/api/bookings/not-a-uuid', renter.auth)).status, 404);
  });

  test('cancelling a hold frees its slots; others cannot cancel it', async () => {
    const date = nextDate();
    const mine = await hold(renter.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    const stranger = await createUser(ctx);
    assert.equal((await post(ctx, `/api/bookings/${mine.body.id}/cancel`, {}, stranger.auth)).status, 404);

    const res = await post(ctx, `/api/bookings/${mine.body.id}/cancel`, {}, renter.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'cancelled');
    assert.equal(await slotCount(mine.body.id), 0);
    assert.equal((await post(ctx, `/api/bookings/${mine.body.id}/cancel`, {}, renter.auth)).status, 409);

    const again = await hold(stranger.auth, { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 });
    assert.equal(again.status, 201);
  });
});
