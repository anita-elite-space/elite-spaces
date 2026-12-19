// Admin section: permissions, studios created by admins, areas, owners and admin management.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createUser, get, post, randomPhone, send, startTestApp, type TestContext, testJpeg, uploadSpacePhotos, markPropertyVerified } from './helpers';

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
  areaSqft: 1000,
  capacity: 30,
  accessNote: 'The key is at the reception desk.',
  locality: 'Kothrud',
  pincode: '411038',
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

    // A draft cannot be published directly: it goes to the BG team first, and only when complete.
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth)).body.error, 'invalid_status');
    const early = await post(ctx, `/api/admin/spaces/${id}/submit`, {}, superAdmin.auth);
    assert.equal(early.status, 400);
    assert.equal(early.body.error, 'listing_incomplete');

    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${id}/hours`, { hours: fullWeek }, superAdmin.auth)).status, 200);
    assert.equal((await uploadSpacePhotos(ctx, `/api/admin/spaces/${id}/photos`, superAdmin.auth, [await testJpeg()])).status, 201);
    const patched = await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 70_000 }, superAdmin.auth);
    assert.equal(patched.body.pricePerHourPaise, 70_000);

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/submit`, {}, superAdmin.auth)).body.status, 'pending_review');
    await markPropertyVerified(ctx, id); // the BG team sends it for final approval
    const published = await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth);
    assert.equal(published.status, 200, JSON.stringify(published.body));
    assert.equal(published.body.status, 'verified');

    const search = await get(ctx, '/api/spaces?locality=Kothrud');
    assert.ok(search.body.items.some((s: { id: number }) => s.id === id));

    const audit = await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'space_publish' AND entity_id = ?", [id]);
    assert.equal(Number((audit as any)[0][0].n), 1);
  });

  test('a studio needs a real owner and a proper area name', async () => {
    const renter = await createUser(ctx, 'renter');
    const noOwner = await post(ctx, '/api/admin/spaces', { ...studio, ownerId: renter.id }, superAdmin.auth);
    assert.equal(noOwner.body.error, 'owner_not_found');
    const ownerId = await newOwner();
    assert.equal((await post(ctx, '/api/admin/spaces', { ...studio, ownerId, locality: '<script>' }, superAdmin.auth)).status, 400);
    assert.equal((await post(ctx, '/api/admin/spaces', { ...studio, ownerId, locality: 'x' }, superAdmin.auth)).status, 400);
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
  test('areas can be added in any city; names are tidied and checked', async () => {
    const delhi = await post(ctx, '/api/admin/localities', { name: 'T-Connaught', city: 'new delhi' }, superAdmin.auth);
    assert.equal(delhi.status, 201, JSON.stringify(delhi.body));
    assert.equal(delhi.body.city, 'New Delhi', 'first letters raised');
    const inDelhi = await get(ctx, '/api/localities?city=New Delhi');
    assert.equal(inDelhi.status, 200);
    assert.deepEqual(inDelhi.body.items.map((l: { name: string }) => l.name), ['T-Connaught']);
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Bad', city: '<b>' }, superAdmin.auth)).status, 400);
    const pune = await post(ctx, '/api/admin/localities', { name: 'T-Wakad', city: 'Pune' }, superAdmin.auth);
    assert.equal(pune.status, 201, JSON.stringify(pune.body));
    assert.equal((await post(ctx, '/api/admin/localities', { name: 'T-Wakad', city: 'Pune' }, superAdmin.auth)).status, 409);
    const onlyPune = await get(ctx, '/api/localities?city=Pune');
    assert.ok(onlyPune.body.items.every((l: { city: string }) => l.city === 'Pune'));
  });

  test('a space can be in any city and a new area; publishing adds the area with its pincode; search filters by city', async () => {
    const ownerId = await newOwner();
    const created = await post(ctx, '/api/admin/spaces', { ...studio, ownerId, city: 'pune', locality: 'T-Tathawade', pincode: '411057' }, superAdmin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.city, 'Pune');
    const id = created.body.id;
    const nashik = await post(ctx, '/api/admin/spaces', { ...studio, ownerId, city: 'Nashik', locality: 'Gangapur Road', pincode: '422013' }, superAdmin.auth);
    assert.equal(nashik.status, 201, 'any city, and a pincode we do not have in our list');
    // A draft's area is not in Admin → Areas yet.
    assert.ok(!(await get(ctx, '/api/localities?city=Pune')).body.items.some((l: { name: string }) => l.name === 'T-Tathawade'));

    await send(ctx, 'PUT', `/api/admin/spaces/${id}/hours`, { hours: fullWeek }, superAdmin.auth);
    await uploadSpacePhotos(ctx, `/api/admin/spaces/${id}/photos`, superAdmin.auth, [await testJpeg()]);
    await post(ctx, `/api/admin/spaces/${id}/submit`, {}, superAdmin.auth);
    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/publish`, {}, superAdmin.auth)).status, 200);

    const areas = await get(ctx, '/api/admin/localities', superAdmin.auth);
    const added = areas.body.items.find((l: { name: string; city: string }) => l.name === 'T-Tathawade' && l.city === 'Pune');
    assert.ok(added, 'the new area joined Admin → Areas');
    assert.deepEqual(added.pincodes.map((p: { pincode: string }) => p.pincode), ['411057']);
    const lookup = await get(ctx, '/api/localities/pincode/411057');
    assert.ok(lookup.body.areas.some((a: { name: string }) => a.name === 'T-Tathawade'));

    const pune = await get(ctx, '/api/spaces?city=Pune');
    assert.ok(pune.body.items.some((s: { id: number; city: string }) => s.id === id && s.city === 'Pune'));
    assert.ok(pune.body.items.every((s: { city: string }) => s.city === 'Pune'));
    const mumbaiSearch = await get(ctx, '/api/spaces?city=Mumbai');
    assert.equal(mumbaiSearch.status, 200);
    assert.ok(!mumbaiSearch.body.items.some((s: { id: number }) => s.id === id), 'a Pune space is not in Mumbai results');
    assert.equal((await get(ctx, '/api/spaces?city=Delhi')).status, 200);
  });
});
