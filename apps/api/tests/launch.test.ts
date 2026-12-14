// Launch phases: BOOKINGS_OPEN / TALENT_OPEN. Closed = no new bookings, payments or reschedules / talent hidden;
// owners, staff and browsing spaces keep working. Not set: open outside production, closed in production.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let env: typeof import('../src/config/env').env;
before(async () => {
  ctx = await startTestApp();
  env = (await import('../src/config/env')).env;
});
after(async () => {
  env.BOOKINGS_OPEN = undefined;
  env.TALENT_OPEN = undefined;
  await ctx.close();
});

describe('launch phases', () => {
  test('phase 1: customers can look at spaces but not book; talent hidden; owners and staff work', async () => {
    env.BOOKINGS_OPEN = 'false';
    env.TALENT_OPEN = 'false';
    try {
      assert.deepEqual((await get(ctx, '/api/config')).body, { bookingsOpen: false, talentOpen: false });
      const owner = await createUser(ctx, 'owner');
      const space = await createSpace(ctx, owner.id);
      const renter = await createUser(ctx);
      assert.equal((await get(ctx, '/api/spaces')).status, 200, 'browsing spaces works');
      assert.equal((await get(ctx, `/api/spaces/${space.slug}`)).status, 200);
      const hold = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(3), '10:00'), durationMinutes: 60, acceptDamageTerms: true }, renter.auth);
      assert.equal(hold.status, 403);
      assert.equal(hold.body.error, 'bookings_not_open');
      assert.equal((await post(ctx, '/api/payments/order', { bookingId: '00000000-0000-4000-8000-000000000000' }, renter.auth)).body.error, 'bookings_not_open');
      assert.equal((await get(ctx, '/api/talent')).status, 404, 'talent hidden');
      assert.equal((await get(ctx, '/api/gigs/mine', renter.auth)).status, 404);
      assert.equal((await get(ctx, '/api/owner/spaces', owner.auth)).status, 200, 'owners work');
      const admin = await createUser(ctx, 'admin');
      assert.equal((await get(ctx, '/api/admin/spaces', admin.auth)).status, 200, 'staff work');
    } finally {
      env.BOOKINGS_OPEN = undefined;
      env.TALENT_OPEN = undefined;
    }
  });

  test('phase 2 opens bookings only; phase 3 opens talent', async () => {
    env.BOOKINGS_OPEN = 'true';
    env.TALENT_OPEN = 'false';
    try {
      const owner = await createUser(ctx, 'owner');
      const space = await createSpace(ctx, owner.id);
      const renter = await createUser(ctx);
      const hold = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(3), '11:00'), durationMinutes: 60, acceptDamageTerms: true }, renter.auth);
      assert.equal(hold.status, 201, JSON.stringify(hold.body));
      assert.equal((await get(ctx, '/api/talent')).status, 404);
      env.TALENT_OPEN = 'true';
      assert.equal((await get(ctx, '/api/talent')).status, 200);
      assert.deepEqual((await get(ctx, '/api/config')).body, { bookingsOpen: true, talentOpen: true });
    } finally {
      env.BOOKINGS_OPEN = undefined;
      env.TALENT_OPEN = undefined;
    }
  });
});
