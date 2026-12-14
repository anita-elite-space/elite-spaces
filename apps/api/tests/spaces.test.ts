import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let owner: Awaited<ReturnType<typeof createUser>>;
let renter: Awaited<ReturnType<typeof createUser>>;
let dance: { id: number; slug: string };
let podcast: { id: number; slug: string };
let draft: { id: number; slug: string };

before(async () => {
  ctx = await startTestApp();
  owner = await createUser(ctx, 'owner');
  renter = await createUser(ctx, 'renter');
  dance = await createSpace(ctx, owner.id, { name: 'Dance Baner', locality: 'Baner', spaceType: 'dance', pricePerHourPaise: 60_000 });
  podcast = await createSpace(ctx, owner.id, {
    name: 'Podcast Kothrud', locality: 'Kothrud', spaceType: 'podcast', pricePerHourPaise: 80_000, open: '09:00', close: '18:00',
  });
  draft = await createSpace(ctx, owner.id, { name: 'Unverified', status: 'pending_review' });
});
after(async () => {
  await ctx.close();
});

const names = (body: any) => body.items.map((s: any) => s.name).sort();

describe('GET /api/spaces (search)', () => {
  test('lists only verified spaces', async () => {
    const res = await get(ctx, '/api/spaces');
    assert.equal(res.status, 200);
    assert.deepEqual(names(res.body), ['Dance Baner', 'Podcast Kothrud']);
  });

  test('filters by locality, activity and price', async () => {
    assert.deepEqual(names((await get(ctx, '/api/spaces?locality=Kothrud')).body), ['Podcast Kothrud']);
    assert.deepEqual(names((await get(ctx, '/api/spaces?type=dance')).body), ['Dance Baner']);
    assert.deepEqual(names((await get(ctx, '/api/spaces?maxPricePaise=70000')).body), ['Dance Baner']);
    assert.deepEqual(names((await get(ctx, '/api/spaces?minPricePaise=70000')).body), ['Podcast Kothrud']);
  });

  test('filters by number of guests (seating capacity)', async () => {
    await ctx.db.execute('UPDATE spaces SET capacity = 150 WHERE id = ?', [dance.id]);
    await ctx.db.execute('UPDATE spaces SET capacity = NULL WHERE id = ?', [podcast.id]);
    try {
      assert.deepEqual(names((await get(ctx, '/api/spaces?guests=100')).body), ['Dance Baner']);
      assert.deepEqual(names((await get(ctx, '/api/spaces?guests=150')).body), ['Dance Baner'], 'exactly the capacity fits');
      assert.deepEqual(names((await get(ctx, '/api/spaces?guests=200')).body), []);
      assert.deepEqual(names((await get(ctx, '/api/spaces?guests=10')).body), ['Dance Baner'], 'no seating set = left out');
      assert.deepEqual(names((await get(ctx, '/api/spaces')).body), ['Dance Baner', 'Podcast Kothrud'], 'no guest filter = all');
      assert.equal((await get(ctx, '/api/spaces?guests=0')).status, 400);
      assert.equal((await get(ctx, '/api/spaces?guests=abc')).status, 400);
      assert.equal((await get(ctx, '/api/spaces?guests=99999')).status, 400);
    } finally {
      await ctx.db.execute('UPDATE spaces SET capacity = 30 WHERE id IN (?, ?)', [dance.id, podcast.id]);
    }
  });

  test('filters by opening hours for a date and time', async () => {
    const date = futureDate(5);
    // 19:00-20:00: the podcast studio closes at 18:00
    const res = await get(ctx, `/api/spaces?date=${date}&startTime=19:00&endTime=20:00`);
    assert.deepEqual(names(res.body), ['Dance Baner']);
  });

  test('hides a space that is booked at the requested time', async () => {
    const date = futureDate(6);
    const hold = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: dance.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(hold.status, 201);
    const res = await get(ctx, `/api/spaces?date=${date}&startTime=10:30&endTime=11:30`);
    assert.deepEqual(names(res.body), ['Podcast Kothrud']);
    const later = await get(ctx, `/api/spaces?date=${date}&startTime=11:00&endTime=12:00`);
    assert.deepEqual(names(later.body), ['Dance Baner', 'Podcast Kothrud']);
  });

  test('rejects bad filters', async () => {
    assert.equal((await get(ctx, '/api/spaces?type=spaceship')).status, 400);
    assert.equal((await get(ctx, '/api/spaces?date=2027-01-15')).status, 400); // time missing
    assert.equal((await get(ctx, `/api/spaces?date=${futureDate(3)}&startTime=12:00&endTime=11:00`)).status, 400);
    assert.equal((await get(ctx, `/api/spaces?date=${futureDate(3)}&startTime=12:15&endTime=13:00`)).status, 400);
  });

  test('a filter value cannot inject SQL', async () => {
    const res = await get(ctx, `/api/spaces?locality=${encodeURIComponent("Baner' OR '1'='1")}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, []);
  });
});

describe('GET /api/spaces/:idOrSlug', () => {
  test('returns the space page by id or slug', async () => {
    const byId = await get(ctx, `/api/spaces/${podcast.id}`);
    assert.equal(byId.status, 200);
    assert.equal(byId.body.name, 'Podcast Kothrud');
    assert.equal(byId.body.openingHours.length, 7);
    assert.deepEqual(byId.body.openingHours[0], { weekday: 0, open: '09:00', close: '18:00' });
    const bySlug = await get(ctx, `/api/spaces/${podcast.slug}`);
    assert.equal(bySlug.body.id, podcast.id);
  });

  test('unverified or unknown spaces are 404', async () => {
    assert.equal((await get(ctx, `/api/spaces/${draft.id}`)).status, 404);
    assert.equal((await get(ctx, '/api/spaces/999999')).status, 404);
    assert.equal((await get(ctx, '/api/spaces/Not_A_Slug!')).status, 404);
  });
});

describe('GET /api/spaces/:id/availability', () => {
  test('lists 30-minute slots within opening hours, converted to UTC', async () => {
    const date = futureDate(10);
    const res = await get(ctx, `/api/spaces/${podcast.id}/availability?date=${date}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.slots.length, 18); // 09:00-18:00
    assert.equal(res.body.slots[0].startsAt, istIso(date, '09:00')); // 03:30 UTC
    assert.equal(res.body.slots.at(-1).endsAt, istIso(date, '18:00'));
    assert.ok(res.body.slots.every((s: any) => s.available));
  });

  test('booked slots and owner blocks are unavailable', async () => {
    const date = futureDate(11);
    const hold = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: podcast.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(hold.status, 201);
    await ctx.db.execute('INSERT INTO availability_blocks (space_id, starts_at, ends_at) VALUES (?, ?, ?)', [
      podcast.id, new Date(istIso(date, '15:00')), new Date(istIso(date, '16:00')),
    ]);
    const res = await get(ctx, `/api/spaces/${podcast.id}/availability?date=${date}`);
    const unavailable = res.body.slots.filter((s: any) => !s.available).map((s: any) => s.startsAt);
    assert.deepEqual(unavailable, [istIso(date, '10:00'), istIso(date, '10:30'), istIso(date, '15:00'), istIso(date, '15:30')]);
  });

  test('past slots are unavailable', async () => {
    const res = await get(ctx, `/api/spaces/${dance.id}/availability?date=${futureDate(-1)}`);
    assert.ok(res.body.slots.length > 0);
    assert.ok(res.body.slots.every((s: any) => !s.available));
  });

  test('rejects an invalid date', async () => {
    assert.equal((await get(ctx, `/api/spaces/${dance.id}/availability?date=2027-02-30`)).status, 400);
  });
});
