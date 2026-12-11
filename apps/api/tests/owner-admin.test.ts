import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

const validSpace = {
  name: 'Demo Groove Studio',
  description: 'Sprung wooden floor, full-length mirrors.',
  spaceType: 'dance',
  locality: 'Aundh',
  address: '12 Demo Road, Aundh, Pune',
  lat: 18.558,
  lng: 73.807,
};
const fullWeek = Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: '08:00', close: '21:00' }));

/** Signs up a renter and turns them into an owner; returns the owner-role token. */
async function newOwner(name = 'Demo Owner') {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name }, user.auth);
  assert.equal(res.status, 200);
  return { id: user.id, auth: bearer(res.body.accessToken) };
}

/** Owner creates a complete listing and submits it; returns its id. */
async function submittedSpace(auth: Record<string, string>, overrides: Record<string, unknown> = {}) {
  const created = await post(ctx, '/api/owner/spaces', { ...validSpace, ...overrides }, auth);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }, auth)).status, 200);
  assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${id}/photos`, { photos: [{ url: 'https://placehold.co/800x600?text=Demo' }] }, auth)).status, 200);
  assert.equal((await post(ctx, `/api/owner/spaces/${id}/submit`, {}, auth)).status, 200);
  return id as number;
}

describe('becoming an owner', () => {
  test('a renter onboards and gets a token with the owner role', async () => {
    const user = await createUser(ctx, 'renter');
    assert.equal((await get(ctx, '/api/owner/spaces', user.auth)).status, 403);
    const res = await post(ctx, '/api/owner/onboard', { name: 'Asha Demo' }, user.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'owner');
    assert.equal((await get(ctx, '/api/owner/spaces', bearer(res.body.accessToken))).status, 200);
    const me = await get(ctx, '/api/users/me', bearer(res.body.accessToken));
    assert.deepEqual({ name: me.body.name, role: me.body.role }, { name: 'Asha Demo', role: 'owner' });
  });

  test('an admin cannot onboard as an owner; sign-in is required', async () => {
    assert.equal((await post(ctx, '/api/owner/onboard', { name: 'Admin' }, admin.auth)).status, 409);
    assert.equal((await post(ctx, '/api/owner/onboard', { name: 'Nobody' })).status, 401);
  });
});

describe('owner listings', () => {
  test('creates a draft with a slug; drafts are not public', async () => {
    const owner = await newOwner();
    const res = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'draft');
    assert.match(res.body.slug, /^demo-groove-studio(-[0-9a-f]{6})?$/);
    assert.equal(res.body.minBookingMinutes, 60);
    assert.equal(res.body.instantBook, true);
    assert.equal((await get(ctx, `/api/spaces/${res.body.id}`)).status, 404);

    const twin = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    assert.notEqual(twin.body.slug, res.body.slug, 'same name gets a unique slug');
  });

  test('rejects invalid listing data', async () => {
    const owner = await newOwner();
    const bad = [
      { ...validSpace, pricePerHourPaise: 55_000 }, // owners never set the price (Elite Spaces does)
      { ...validSpace, minBookingMinutes: 45 },
      { ...validSpace, spaceType: 'spaceship' },
      { ...validSpace, status: 'verified' }, // owners cannot set status
      { ...validSpace, name: '' },
    ];
    for (const body of bad) {
      assert.equal((await post(ctx, '/api/owner/spaces', body, owner.auth)).status, 400, JSON.stringify(body));
    }
  });

  test('edits apply; other owners get 404 and renters 403', async () => {
    const owner = await newOwner();
    const other = await newOwner('Other Owner');
    const renter = await createUser(ctx, 'renter');
    const { body: space } = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);

    const res = await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { instantBook: false }, owner.auth);
    assert.equal(res.status, 200);
    assert.equal(res.body.instantBook, false);
    assert.equal(res.body.pricePerHourPaise, undefined, 'owners never see the price');
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { pricePerHourPaise: 65_000 }, owner.auth)).status, 400, 'owners cannot set the price');
    const list = await get(ctx, '/api/owner/spaces', owner.auth);
    assert.ok(!JSON.stringify(list.body).includes('pricePerHourPaise'), 'no price in the studio list');

    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { name: 'Hijacked' }, other.auth)).status, 404);
    assert.equal((await get(ctx, `/api/owner/spaces/${space.id}`, other.auth)).status, 404);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { name: 'Hijacked' }, renter.auth)).status, 403);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, {}, owner.auth)).status, 400);

    const mine = await get(ctx, '/api/owner/spaces', other.auth);
    assert.ok(mine.body.items.every((s: any) => s.id !== space.id), "other owner's list excludes it");
  });

  test('opening hours, photos, equipment and rules are validated and replaced', async () => {
    const owner = await newOwner();
    const { body: space } = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    const url = `/api/owner/spaces/${space.id}`;

    const overlap = [{ weekday: 1, open: '08:00', close: '12:00' }, { weekday: 1, open: '11:00', close: '15:00' }];
    assert.equal((await send(ctx, 'PUT', `${url}/hours`, { hours: overlap }, owner.auth)).status, 400);
    assert.equal((await send(ctx, 'PUT', `${url}/hours`, { hours: [{ weekday: 1, open: '18:00', close: '09:00' }] }, owner.auth)).status, 400);
    assert.equal((await send(ctx, 'PUT', `${url}/hours`, { hours: [{ weekday: 1, open: '08:15', close: '09:00' }] }, owner.auth)).status, 400);
    const split = [{ weekday: 1, open: '07:00', close: '12:00' }, { weekday: 1, open: '16:00', close: '22:00' }];
    const hours = await send(ctx, 'PUT', `${url}/hours`, { hours: split }, owner.auth);
    assert.equal(hours.status, 200);
    assert.deepEqual(hours.body.openingHours, [{ weekday: 1, open: '07:00', close: '12:00' }, { weekday: 1, open: '16:00', close: '22:00' }]);

    assert.equal((await send(ctx, 'PUT', `${url}/photos`, { photos: [{ url: 'http://insecure.example/a.jpg' }] }, owner.auth)).status, 400);
    const eleven = Array.from({ length: 11 }, (_, i) => ({ url: `https://placehold.co/600?text=${i}` }));
    assert.equal((await send(ctx, 'PUT', `${url}/photos`, { photos: eleven }, owner.auth)).status, 400);
    const photos = await send(ctx, 'PUT', `${url}/photos`, { photos: [{ url: 'https://placehold.co/600?text=B' }, { url: 'https://placehold.co/600?text=A' }] }, owner.auth);
    assert.deepEqual(photos.body.photos.map((p: any) => p.url), ['https://placehold.co/600?text=B', 'https://placehold.co/600?text=A']);
    assert.equal(photos.body.photoUrl, 'https://placehold.co/600?text=B', 'first photo is the cover');

    const eq = await send(ctx, 'PUT', `${url}/equipment`, { equipment: [{ name: 'Mirror wall' }, { name: 'Speaker', quantity: 2 }] }, owner.auth);
    assert.deepEqual(eq.body.equipment, [{ name: 'Mirror wall', quantity: 1 }, { name: 'Speaker', quantity: 2 }]);
    const rules = await send(ctx, 'PUT', `${url}/rules`, { rules: ['No outside shoes'] }, owner.auth);
    assert.deepEqual(rules.body.rules, ['No outside shoes']);
    const cleared = await send(ctx, 'PUT', `${url}/rules`, { rules: [] }, owner.auth);
    assert.deepEqual(cleared.body.rules, []);
  });

  test('submit requires a complete listing and only works from draft', async () => {
    const owner = await newOwner();
    const { body: space } = await post(ctx, '/api/owner/spaces', { ...validSpace, description: null }, owner.auth);
    const res = await post(ctx, `/api/owner/spaces/${space.id}/submit`, {}, owner.auth);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'listing_incomplete');
    assert.match(res.body.message, /description.*photo.*opening hours/);

    const id = await submittedSpace(owner.auth);
    const again = await post(ctx, `/api/owner/spaces/${id}/submit`, {}, owner.auth);
    assert.equal(again.status, 409);
  });
});

describe('admin review', () => {
  test('only admins can use admin routes', async () => {
    const owner = await newOwner();
    const renter = await createUser(ctx, 'renter');
    assert.equal((await get(ctx, '/api/admin/spaces', owner.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/spaces', renter.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/spaces')).status, 401);
  });

  test('reject sends the listing back with a note; verify makes it public', async () => {
    const owner = await newOwner('Reviewed Owner');
    const id = await submittedSpace(owner.auth, { name: 'Review Me Studio' });

    const pending = await get(ctx, '/api/admin/spaces?status=pending_review', admin.auth);
    const row = pending.body.items.find((s: any) => s.id === id);
    assert.ok(row, 'listed as pending');
    assert.equal(row.owner.name, 'Reviewed Owner');
    assert.match(row.owner.phone, /^\+91\d{10}$/);

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/reject`, {}, admin.auth)).status, 400, 'reason required');
    const rejected = await post(ctx, `/api/admin/spaces/${id}/reject`, { reason: 'Please add a clearer cover photo' }, admin.auth);
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.status, 'draft');
    const ownerView = await get(ctx, `/api/owner/spaces/${id}`, owner.auth);
    assert.equal(ownerView.body.reviewNote, 'Please add a clearer cover photo');

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth)).status, 409, 'cannot verify a draft');
    const resubmitted = await post(ctx, `/api/owner/spaces/${id}/submit`, {}, owner.auth);
    assert.equal(resubmitted.body.reviewNote, null);

    // Elite Spaces sets the price before the studio can go live.
    const noPrice = await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth);
    assert.equal(noPrice.body.error, 'listing_incomplete');
    assert.match(noPrice.body.message, /price/);
    assert.equal((await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 55_000 }, admin.auth)).status, 200);

    const verified = await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth);
    assert.equal(verified.body.status, 'verified');
    assert.equal((await get(ctx, `/api/spaces/${id}`)).status, 200);
    const search = await get(ctx, '/api/spaces?locality=Aundh');
    assert.ok(search.body.items.some((s: any) => s.id === id), 'appears in public search');

    const [log] = (await ctx.db.query("SELECT action, actor_id FROM audit_log WHERE entity = 'space' AND entity_id = ? ORDER BY id", [id])) as any;
    const actions = log.map((l: any) => l.action);
    for (const a of ['space_create', 'space_hours', 'space_photos', 'space_submit', 'space_reject', 'space_verify']) {
      assert.ok(actions.includes(a), `audit_log has ${a}`);
    }
    assert.equal(log.find((l: any) => l.action === 'space_verify').actor_id, admin.id);
  });

  test('suspend hides a live listing and blocks new holds; unsuspend restores it', async () => {
    const owner = await newOwner();
    const id = await submittedSpace(owner.auth);
    await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 55_000 }, admin.auth);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth)).status, 200);
    const renter = await createUser(ctx, 'renter');

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/suspend`, { reason: 'Complaint under review' }, admin.auth)).status, 200);
    assert.equal((await get(ctx, `/api/spaces/${id}`)).status, 404);
    const hold = await post(ctx, '/api/bookings/hold', { spaceId: id, startsAt: istIso(futureDate(3), '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(hold.status, 404);

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/unsuspend`, {}, admin.auth)).status, 200);
    assert.equal((await get(ctx, `/api/spaces/${id}`)).status, 200);
  });
});

describe('owner blocks and calendar', () => {
  test('a block cannot cover an existing booking, and prevents new holds', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const renter = await createUser(ctx, 'renter');
    const date = futureDate(4);
    const held = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(held.status, 201);

    const url = `/api/owner/spaces/${space.id}/blocks`;
    const clash = await post(ctx, url, { startsAt: istIso(date, '10:30'), endsAt: istIso(date, '12:00') }, owner.auth);
    assert.equal(clash.status, 409);
    assert.equal(clash.body.error, 'overlaps_booking');

    const block = await post(ctx, url, { startsAt: istIso(date, '14:00'), endsAt: istIso(date, '16:00'), reason: 'Maintenance' }, owner.auth);
    assert.equal(block.status, 201);
    const blocked = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(date, '15:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(blocked.status, 409);

    assert.equal((await post(ctx, url, { startsAt: istIso(date, '18:00'), endsAt: istIso(date, '17:00') }, owner.auth)).status, 400);

    const list = await get(ctx, url, owner.auth);
    assert.deepEqual(list.body.items.map((b: any) => b.reason), ['Maintenance']);

    const other = await newOwner('Other');
    assert.equal((await send(ctx, 'DELETE', `${url}/${block.body.id}`, undefined, other.auth)).status, 404);
    assert.equal((await send(ctx, 'DELETE', `${url}/${block.body.id}`, undefined, owner.auth)).status, 204);
    const after = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(date, '15:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(after.status, 201);
  });

  test("the calendar shows bookings on my spaces only, with first name and code but no contact or amount", async () => {
    const owner = await newOwner();
    const other = await newOwner('Other');
    const mySpace = await createSpace(ctx, owner.id);
    const theirSpace = await createSpace(ctx, other.id);
    const renter = await createUser(ctx, 'renter');
    await ctx.db.execute("UPDATE users SET name = 'Ravi Demo' WHERE id = ?", [renter.id]);
    const date = futureDate(7);
    const mine = await post(ctx, '/api/bookings/hold', { spaceId: mySpace.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    await post(ctx, '/api/bookings/hold', { spaceId: theirSpace.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);

    const res = await get(ctx, '/api/owner/bookings', owner.auth);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items.map((b: any) => b.id), [mine.body.id]);
    assert.deepEqual(res.body.items[0].renter, { firstName: 'Ravi' }, 'first name only');
    assert.equal(res.body.items[0].amountPaise, undefined, 'no amounts for owners');
    assert.match(res.body.items[0].code, /^ES-[0-9A-F]{6}$/);
    assert.ok(!JSON.stringify(res.body).includes('+91'), 'no phone numbers in the calendar');

    const filtered = await get(ctx, `/api/owner/bookings?spaceId=${theirSpace.id}`, owner.auth);
    assert.deepEqual(filtered.body.items, []);
    assert.equal((await get(ctx, '/api/owner/bookings?from=2027-01-01T00:00:00Z&to=2026-01-01T00:00:00Z', owner.auth)).status, 400);
  });
});
