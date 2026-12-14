// Customer prices by time slot: set by admins, charged on the booking hold, shown publicly, hidden from owners.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
before(async () => {
  ctx = await startTestApp();
});
after(async () => {
  await ctx.close();
});

/** A future local date that is a weekday (Mon-Fri) or a weekend day. */
function nextDate(weekend: boolean): string {
  for (let d = 3; d < 20; d++) {
    const date = futureDate(d);
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    if ((wd === 0 || wd === 6) === weekend) return date;
  }
  throw new Error('no date');
}

const PRICES = [
  { slot: 'morning', pricePaise: 50_000 },
  { slot: 'afternoon', pricePaise: 60_000 },
  { slot: 'evening', pricePaise: 80_000 },
  { slot: 'weekend', pricePaise: 90_000 },
  { slot: 'half_day', pricePaise: 200_000 },
];

describe('customer prices by time slot', () => {
  test('admins set them; holds are charged by slot; public pages show them; owners never see them', async () => {
    const admin = await createUser(ctx, 'admin');
    const viewer = await createUser(ctx, 'admin', ['studios.review']);
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id, { pricePerHourPaise: 70_000 });
    const url = `/api/admin/spaces/${space.id}/prices`;

    assert.equal((await send(ctx, 'PUT', url, { prices: PRICES }, viewer.auth)).status, 403, 'needs studios.manage');
    assert.equal((await send(ctx, 'PUT', url, { prices: PRICES }, owner.auth)).status, 403);
    assert.equal((await send(ctx, 'PUT', url, { prices: [{ slot: 'morning', pricePaise: 100.5 }] }, admin.auth)).status, 400);
    assert.equal((await send(ctx, 'PUT', url, { prices: [{ slot: 'morning', pricePaise: 50_000 }, { slot: 'morning', pricePaise: 60_000 }] }, admin.auth)).status, 400);
    const saved = await send(ctx, 'PUT', url, { prices: PRICES }, admin.auth);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.prices, { morning: 50_000, afternoon: 60_000, evening: 80_000, weekend: 90_000, half_day: 200_000 });

    // Public: prices and the "from" price; search filters on the "from" price.
    const pub = await get(ctx, `/api/spaces/${space.slug}`);
    assert.equal(pub.body.fromPricePerHourPaise, 50_000);
    assert.equal(pub.body.prices.evening, 80_000);
    const search = await get(ctx, '/api/spaces?maxPricePaise=55000');
    assert.ok(search.body.items.some((s: { id: number }) => s.id === space.id), 'found by its cheapest hourly price');

    // Owners never see customer prices.
    const mine = await get(ctx, `/api/owner/spaces/${space.id}`, owner.auth);
    assert.equal(mine.status, 200);
    for (const k of ['prices', 'pricePerHourPaise', 'fromPricePerHourPaise']) assert.equal(mine.body[k], undefined, k);

    // Weekday 11:00-13:00 = 1 h morning + 1 h afternoon.
    const renter = await createUser(ctx);
    const weekday = nextDate(false);
    const a = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(weekday, '11:00'), durationMinutes: 120 }, renter.auth);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(a.body.amountPaise, 110_000);
    // Weekday 16:30-17:30 = 30 min afternoon + 30 min evening.
    const b = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(weekday, '16:30'), durationMinutes: 60 }, renter.auth);
    assert.equal(b.body.amountPaise, 30_000 + 40_000);
    // Weekend: weekend rate all day.
    const weekend = nextDate(true);
    const c = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(weekend, '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(c.body.amountPaise, 90_000);
    // 4 hours on a weekday: the half-day package (2,000) is cheaper than hourly (2 x 500 + 2 x 600 = 2,200).
    const renter2 = await createUser(ctx);
    const d = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(weekday, '07:00'), durationMinutes: 240 }, renter2.auth);
    assert.equal(d.status, 201, JSON.stringify(d.body));
    assert.equal(d.body.amountPaise, 200_000);
    const [[row]] = (await ctx.db.query('SELECT commission_paise FROM bookings WHERE public_id = ?', [d.body.id])) as any;
    assert.equal(Number(row.commission_paise), 30_000, '15% of what the customer pays');

    // Saving prices sets the base price to the lowest hourly price (there is no separate base price field any more);
    // an hourly slot left empty uses it.
    const [[base]] = (await ctx.db.query('SELECT price_per_hour_paise AS p FROM spaces WHERE id = ?', [space.id])) as any;
    assert.equal(Number(base.p), 50_000);
    assert.equal((await send(ctx, 'PUT', url, { prices: [{ slot: 'morning', pricePaise: 55_000 }] }, admin.auth)).status, 200);
    const e = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(weekday, '19:00'), durationMinutes: 60 }, renter2.auth);
    assert.equal(e.body.amountPaise, 55_000, 'evening left empty uses the lowest hourly price');
  });
});
