// Admin section: permissions, studios created by admins, areas, owners and admin management.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createUser, get, post, randomPhone, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let superAdmin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  superAdmin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

const studio = {
  name: 'Admin Made Studio',
  description: 'Mirrors, sound system, sprung floor.',
  spaceType: 'dance',
  locality: 'Kothrud',
  address: '5 Test Lane, Kothrud, Pune',
  pricePerHourPaise: 60_000,
};
const fullWeek = Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: '09:00', close: '21:00' }));

async function newOwner() {
  const res = await post(ctx, '/api/admin/owners', { phone: randomPhone(), name: 'Owner Made By Admin' }, superAdmin.auth);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.id as number;
}

describe('permissions', () => {
  test('renters and owners cannot use the admin API', async () => {
    for (const role of ['renter', 'owner'] as const) {
      const u = await createUser(ctx, role);
      assert.equal((await get(ctx, '/api/admin/dashboard', u.auth)).status, 403);
      assert.equal((await get(ctx, '/api/admin/spaces', u.auth)).status, 403);
    }
  });

  test('an admin only reaches the parts they have permission for', async () => {
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    assert.deepEqual((await get(ctx, '/api/admin/me', reviewer.auth)).body.permissions, ['studios.review']);
    assert.equal((await get(ctx, '/api/admin/spaces', reviewer.auth)).status, 200);
    assert.equal((await post(ctx, '/api/admin/spaces', { ...studio, ownerId: 1 }, reviewer.auth)).status, 403);
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Nope' }, reviewer.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/admins', reviewer.auth)).status, 403);
    const missing = await post(ctx, '/api/admin/owners', { phone: randomPhone(), name: 'X Y' }, reviewer.auth);
    assert.equal(missing.body.error, 'missing_permission');
  });

  test('removing a permission takes effect on the next request', async () => {
    const helper = await createUser(ctx, 'admin', ['areas.manage']);
    assert.equal((await get(ctx, '/api/admin/localities', helper.auth)).status, 200);
    assert.equal((await send(ctx, 'PUT', `/api/admin/admins/${helper.id}/permissions`, { permissions: [] }, superAdmin.auth)).status, 200);
    assert.equal((await get(ctx, '/api/admin/localities', helper.auth)).status, 403);
  });
});

describe('studios created by an admin', () => {
  test('admin creates, completes and publishes a studio; it appears in public search', async () => {
    const ownerId = await newOwner();
    const created = await post(ctx, '/api/admin/spaces', { ...studio, ownerId }, superAdmin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.id;
    assert.equal(created.body.status, 'draft');
    assert.equal(created.body.owner.id, ownerId);

    // Incomplete listing cannot be published.
    const early = await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth);
    assert.equal(early.status, 400);
    assert.equal(early.body.error, 'listing_incomplete');

    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${id}/hours`, { hours: fullWeek }, superAdmin.auth)).status, 200);
    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${id}/photos`, { photos: [{ url: 'https://placehold.co/800x600' }] }, superAdmin.auth)).status, 200);
    const patched = await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 70_000 }, superAdmin.auth);
    assert.equal(patched.body.pricePerHourPaise, 70_000);

    const published = await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth);
    assert.equal(published.status, 200, JSON.stringify(published.body));
    assert.equal(published.body.status, 'verified');

    const search = await get(ctx, '/api/spaces?locality=Kothrud');
    assert.ok(search.body.items.some((s: { id: number }) => s.id === id));

    const audit = await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'space_publish' AND entity_id = ?", [id]);
    assert.equal(Number((audit as any)[0][0].n), 1);
  });

  test('a studio needs a real owner and a known area', async () => {
    const renter = await createUser(ctx, 'renter');
    const noOwner = await post(ctx, '/api/admin/spaces', { ...studio, ownerId: renter.id }, superAdmin.auth);
    assert.equal(noOwner.body.error, 'owner_not_found');
    const ownerId = await newOwner();
    const badArea = await post(ctx, '/api/admin/spaces', { ...studio, ownerId, locality: 'Atlantis' }, superAdmin.auth);
    assert.equal(badArea.status, 400);
    assert.equal(badArea.body.error, 'unknown_area');
  });
});

describe('areas', () => {
  test('add, rename and switch off an area', async () => {
    const created = await post(ctx, '/api/admin/localities', { name: 'T-Wakad' }, superAdmin.auth);
    assert.equal(created.status, 201);
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Wakad' }, superAdmin.auth)).status, 409);
    assert.ok((await get(ctx, '/api/localities')).body.items.some((l: { name: string }) => l.name === 'T-Wakad'));

    const renamed = await send(ctx, 'PATCH', `/api/admin/localities/${created.body.id}`, { name: 'T-Wakad West' }, superAdmin.auth);
    assert.equal(renamed.body.name, 'T-Wakad West');

    const off = await send(ctx, 'PATCH', `/api/admin/localities/${created.body.id}`, { isActive: false }, superAdmin.auth);
    assert.equal(off.status, 200);
    assert.ok(!(await get(ctx, '/api/localities')).body.items.some((l: { name: string }) => l.name === 'T-Wakad West'));
  });
});

describe('owners', () => {
  test('admin adds an owner by phone, a renter can be upgraded, duplicates are refused', async () => {
    const phone = randomPhone();
    const a = await post(ctx, '/api/admin/owners', { phone, name: 'New Owner' }, superAdmin.auth);
    assert.equal(a.status, 201);
    assert.equal(a.body.phone, `+91${phone}`);
    assert.equal((await post(ctx, '/api/admin/owners', { phone, name: 'Again' }, superAdmin.auth)).body.error, 'already_owner');

    const found = await get(ctx, `/api/admin/owners?q=${phone}`, superAdmin.auth);
    assert.equal(found.body.items.length, 1);
  });
});

describe('admins', () => {
  test('super admin adds an admin with chosen permissions and removes them', async () => {
    const created = await post(ctx, '/api/admin/admins', { phone: randomPhone(), name: 'Reviewer', permissions: ['studios.review'] }, superAdmin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.deepEqual(created.body.permissions, ['studios.review']);
    assert.ok((await get(ctx, '/api/admin/admins', superAdmin.auth)).body.items.some((a: { id: number }) => a.id === created.body.id));

    assert.equal((await send(ctx, 'DELETE', `/api/admin/admins/${created.body.id}`, undefined, superAdmin.auth)).status, 204);
    const [rows] = (await ctx.db.query('SELECT role FROM users WHERE id = ?', [created.body.id])) as any;
    assert.equal(rows[0].role, 'renter');
  });

  test('cannot lock everyone out of admin management', async () => {
    const self = await send(ctx, 'PUT', `/api/admin/admins/${superAdmin.id}/permissions`, { permissions: ['studios.manage'] }, superAdmin.auth);
    assert.equal(self.body.error, 'own_super_admin');
    const removeSelf = await send(ctx, 'DELETE', `/api/admin/admins/${superAdmin.id}`, undefined, superAdmin.auth);
    assert.equal(removeSelf.body.error, 'remove_self');
  });

  test('unknown permissions are rejected', async () => {
    const res = await post(ctx, '/api/admin/admins', { phone: randomPhone(), permissions: ['everything'] }, superAdmin.auth);
    assert.equal(res.status, 400);
  });
});

describe('cities', () => {
  test('areas belong to a city; the same name can exist in two cities', async () => {
    const mumbai = await post(ctx, '/api/admin/localities', { name: 'T-Andheri', city: 'Mumbai' }, superAdmin.auth);
    assert.equal(mumbai.status, 201, JSON.stringify(mumbai.body));
    assert.equal(mumbai.body.city, 'Mumbai');
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Andheri', city: 'Bengaluru' }, superAdmin.auth)).status, 201);
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Andheri', city: 'Mumbai' }, superAdmin.auth)).status, 409);
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Nowhere', city: 'Delhi' }, superAdmin.auth)).status, 400);

    const onlyMumbai = await get(ctx, '/api/localities?city=Mumbai');
    assert.ok(onlyMumbai.body.items.length > 0);
    assert.ok(onlyMumbai.body.items.every((l: { city: string }) => l.city === 'Mumbai'));
  });

  test('a studio must use an area of its own city, and search filters by city', async () => {
    await post(ctx, '/api/admin/localities', { name: 'T-Koramangala', city: 'Bengaluru' }, superAdmin.auth);
    const ownerId = await newOwner();

    // Baner is a Pune area, not a Bengaluru one.
    const wrong = await post(ctx, '/api/admin/spaces', { ...studio, ownerId, city: 'Bengaluru', locality: 'Baner' }, superAdmin.auth);
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error, 'unknown_area');

    const created = await post(ctx, '/api/admin/spaces', { ...studio, ownerId, city: 'Bengaluru', locality: 'T-Koramangala' }, superAdmin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.city, 'Bengaluru');
    const id = created.body.id;

    // Moving to Mumbai while keeping a Bengaluru area is refused.
    const move = await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { city: 'Mumbai' }, superAdmin.auth);
    assert.equal(move.body.error, 'unknown_area');

    await send(ctx, 'PUT', `/api/admin/spaces/${id}/hours`, { hours: fullWeek }, superAdmin.auth);
    await send(ctx, 'PUT', `/api/admin/spaces/${id}/photos`, { photos: [{ url: 'https://placehold.co/800x600' }] }, superAdmin.auth);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth)).status, 200);

    const blr = await get(ctx, '/api/spaces?city=Bengaluru');
    assert.ok(blr.body.items.some((s: { id: number; city: string }) => s.id === id && s.city === 'Bengaluru'));
    assert.ok(blr.body.items.every((s: { city: string }) => s.city === 'Bengaluru'));
    const pune = await get(ctx, '/api/spaces?city=Pune');
    assert.ok(!pune.body.items.some((s: { id: number }) => s.id === id));
    // No city filter: every city.
    assert.ok((await get(ctx, '/api/spaces')).body.items.some((s: { id: number }) => s.id === id));
    assert.equal((await get(ctx, '/api/spaces?city=Delhi')).status, 400);
  });
});
