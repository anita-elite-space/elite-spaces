import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, setOwnerRates, startTestApp, testJpeg, uploadSpacePhotos, type TestContext, markPropertyVerified, sendForReview } from './helpers';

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
  areaSqft: 900,
  capacity: 25,
  accessNote: 'Collect the key from the security guard at the main gate.',
  locality: 'Aundh',
  pincode: '411007',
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
  assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, auth, [await testJpeg()])).status, 201);
  assert.equal((await setOwnerRates(ctx, id, auth)).status, 200);
  assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, auth)).status, 200);
  return id as number;
}

describe('activities, area and seating', () => {
  test('several activities (incl. events hall), area and capacity; search finds the space under each activity', async () => {
    const owner = await newOwner();
    const { spaceType: _main, ...rest } = validSpace;
    assert.equal((await post(ctx, '/api/owner/spaces', { ...rest, activities: [] }, owner.auth)).status, 400, 'at least one activity');
    assert.equal((await post(ctx, '/api/owner/spaces', { ...rest, activities: ['dance', 'disco'] }, owner.auth)).status, 400);
    assert.equal((await post(ctx, '/api/owner/spaces', { ...rest, activities: ['dance'], capacity: 0 }, owner.auth)).status, 400);
    assert.equal((await post(ctx, '/api/owner/spaces', { ...rest, activities: ['dance'], areaSqft: 10 }, owner.auth)).status, 400);

    const created = await post(ctx, '/api/owner/spaces', { ...rest, name: 'Multi Hall', activities: ['events', 'dance', 'events'], areaSqft: 2500, capacity: 150 }, owner.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.id;
    let mine = (await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).body;
    assert.equal(mine.spaceType, 'events', 'first ticked is the main activity');
    assert.deepEqual(mine.activities, ['events', 'dance'], 'duplicates removed');
    assert.deepEqual([mine.areaSqft, mine.capacity], [2500, 150]);

    // Unticking the main activity moves it to the next one.
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { activities: ['dance', 'workshop'] }, owner.auth)).status, 200);
    mine = (await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).body;
    assert.equal(mine.spaceType, 'dance');
    assert.deepEqual(mine.activities, ['dance', 'workshop']);

    // Live: found when searching for any of its activities.
    await ctx.db.execute("UPDATE spaces SET status = 'verified', price_per_hour_paise = 100000 WHERE id = ?", [id]);
    const found = async (type: string) => (await get(ctx, `/api/spaces?type=${type}&pageSize=50`)).body.items.some((s: { id: number }) => s.id === id);
    assert.equal(await found('dance'), true);
    assert.equal(await found('workshop'), true);
    assert.equal(await found('events'), false);
    const card = (await get(ctx, '/api/spaces?type=workshop&pageSize=50')).body.items.find((s: { id: number }) => s.id === id);
    assert.deepEqual([card.areaSqft, card.capacity], [2500, 150]);
  });

  test('area and seating are needed before Send for review', async () => {
    const owner = await newOwner();
    const { areaSqft: _a, capacity: _c, ...noSize } = validSpace;
    const created = await post(ctx, '/api/owner/spaces', noSize, owner.auth);
    assert.equal(created.status, 201);
    const id = created.body.id;
    await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }, owner.auth);
    await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()]);
    await setOwnerRates(ctx, id, owner.auth);
    const res = await sendForReview(ctx, id, { acceptTerms: true }, owner.auth);
    assert.equal(res.body.error, 'listing_incomplete');
    assert.match(res.body.message, /sq ft/);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { areaSqft: 600, capacity: 20 }, owner.auth)).status, 200);
    assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, owner.auth)).status, 200);
  });
});

describe('key and entry note', () => {
  test('no contact details; needed for review; customers see it only on a confirmed booking until it ends', async () => {
    const owner = await newOwner();
    const { accessNote: _note, ...noNote } = validSpace;
    for (const bad of ['Call Ramesh on 98765 43210 for the key', 'WhatsApp me when you reach', 'Email keys@studio.com']) {
      const res = await post(ctx, '/api/owner/spaces', { ...validSpace, accessNote: bad }, owner.auth);
      assert.equal(res.body.error, 'contact_info', bad);
    }

    // Needed before Send for review.
    const created = await post(ctx, '/api/owner/spaces', noNote, owner.auth);
    assert.equal(created.status, 201);
    const id = created.body.id;
    await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }, owner.auth);
    await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()]);
    await setOwnerRates(ctx, id, owner.auth);
    const blocked = await sendForReview(ctx, id, { acceptTerms: true }, owner.auth);
    assert.equal(blocked.body.error, 'listing_incomplete');
    assert.match(blocked.body.message, /Key and entry/);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { accessNote: 'Ask Ramesh at the gate.' }, owner.auth)).body.error, undefined);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { accessNote: 'Ping me on insta' }, owner.auth)).body.error, 'contact_info');
    assert.equal((await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).body.accessNote, 'Ask Ramesh at the gate.');

    // Never on the public page; on the customer's booking only while confirmed and not over.
    await ctx.db.execute("UPDATE spaces SET status = 'verified', price_per_hour_paise = 60000 WHERE id = ?", [id]);
    const [[slugRow]] = (await ctx.db.query('SELECT slug FROM spaces WHERE id = ?', [id])) as any;
    assert.ok(!JSON.stringify((await get(ctx, `/api/spaces/${slugRow.slug}`)).body).includes('Ramesh'), 'not public');
    const renter = await createUser(ctx, 'renter');
    const held = await post(ctx, '/api/bookings/hold', { spaceId: id, startsAt: istIso(futureDate(3), '10:00'), durationMinutes: 60, acceptDamageTerms: true }, renter.auth);
    assert.equal(held.status, 201, JSON.stringify(held.body));
    assert.equal(held.body.accessNote, null, 'not while only held');
    await ctx.db.execute("UPDATE bookings SET status = 'confirmed' WHERE public_id = ?", [held.body.id]);
    assert.equal((await get(ctx, `/api/bookings/${held.body.id}`, renter.auth)).body.accessNote, 'Ask Ramesh at the gate.');
    await ctx.db.execute("UPDATE bookings SET status = 'cancelled' WHERE public_id = ?", [held.body.id]);
    assert.equal((await get(ctx, `/api/bookings/${held.body.id}`, renter.auth)).body.accessNote, null, 'not after cancelling');
  });
});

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
      { ...validSpace, minBookingMinutes: 120 }, // owners never set the shortest booking (Elite Spaces does)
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

    // Photos are uploaded (tests/studio-photos.test.ts covers them); pasted links are no longer accepted.
    assert.equal((await send(ctx, 'PUT', `${url}/photos`, { photos: [{ url: 'https://placehold.co/600' }] }, owner.auth)).status, 404);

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
    const res = await sendForReview(ctx, space.id, { acceptTerms: true }, owner.auth);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'listing_incomplete');
    assert.match(res.body.message, /description.*photo.*opening hours/);

    const id = await submittedSpace(owner.auth);
    const again = await sendForReview(ctx, id, { acceptTerms: true }, owner.auth);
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

    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth)).status, 409, 'cannot verify a draft');
    const resubmitted = await sendForReview(ctx, id, { acceptTerms: true }, owner.auth);
    assert.equal(resubmitted.body.reviewNote, null);

    // Elite Spaces sets the price before the studio can go live.
    await markPropertyVerified(ctx, id);
    const noPrice = await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth);
    assert.equal(noPrice.body.error, 'listing_incomplete');
    assert.match(noPrice.body.message, /price/);
    assert.equal((await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 55_000 }, admin.auth)).status, 200);

    await markPropertyVerified(ctx, id);
    const verified = await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth);
    assert.equal(verified.body.status, 'verified');
    assert.equal((await get(ctx, `/api/spaces/${id}`)).status, 200);
    const search = await get(ctx, '/api/spaces?locality=Aundh');
    assert.ok(search.body.items.some((s: any) => s.id === id), 'appears in public search');

    const [log] = (await ctx.db.query("SELECT action, actor_id FROM audit_log WHERE entity = 'space' AND entity_id = ? ORDER BY id", [id])) as any;
    const actions = log.map((l: any) => l.action);
    for (const a of ['space_create', 'space_hours', 'space_photos_upload', 'space_submit', 'space_reject', 'space_verify']) {
      assert.ok(actions.includes(a), `audit_log has ${a}`);
    }
    assert.equal(log.find((l: any) => l.action === 'space_verify').actor_id, admin.id);
  });

  test('suspend hides a live listing and blocks new holds; unsuspend restores it', async () => {
    const owner = await newOwner();
    const id = await submittedSpace(owner.auth);
    await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { pricePerHourPaise: 55_000 }, admin.auth);
    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, admin.auth)).status, 200);
    const renter = await createUser(ctx, 'renter');

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/suspend`, { reason: 'Complaint under review' }, admin.auth)).status, 200);
    assert.equal((await get(ctx, `/api/spaces/${id}`)).status, 404);
    const hold = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: id, startsAt: istIso(futureDate(3), '10:00'), durationMinutes: 60 }, renter.auth);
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
    const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(held.status, 201);

    const url = `/api/owner/spaces/${space.id}/blocks`;
    const clash = await post(ctx, url, { startsAt: istIso(date, '10:30'), endsAt: istIso(date, '12:00') }, owner.auth);
    assert.equal(clash.status, 409);
    assert.equal(clash.body.error, 'overlaps_booking');

    const block = await post(ctx, url, { startsAt: istIso(date, '14:00'), endsAt: istIso(date, '16:00'), reason: 'Maintenance' }, owner.auth);
    assert.equal(block.status, 201);
    const blocked = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(date, '15:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(blocked.status, 409);

    assert.equal((await post(ctx, url, { startsAt: istIso(date, '18:00'), endsAt: istIso(date, '17:00') }, owner.auth)).status, 400);

    // The reason is optional: missing or null both work (the calendar form may send either).
    const noReason = await post(ctx, url, { startsAt: istIso(date, '18:00'), endsAt: istIso(date, '19:00') }, owner.auth);
    assert.equal(noReason.status, 201, JSON.stringify(noReason.body));
    const nullReason = await post(ctx, url, { startsAt: istIso(date, '19:00'), endsAt: istIso(date, '20:00'), reason: null }, owner.auth);
    assert.equal(nullReason.status, 201, JSON.stringify(nullReason.body));
    await send(ctx, 'DELETE', `${url}/${noReason.body.id}`, undefined, owner.auth);
    await send(ctx, 'DELETE', `${url}/${nullReason.body.id}`, undefined, owner.auth);

    const list = await get(ctx, url, owner.auth);
    assert.deepEqual(list.body.items.map((b: any) => b.reason), ['Maintenance']);

    const other = await newOwner('Other');
    assert.equal((await send(ctx, 'DELETE', `${url}/${block.body.id}`, undefined, other.auth)).status, 404);
    assert.equal((await send(ctx, 'DELETE', `${url}/${block.body.id}`, undefined, owner.auth)).status, 204);
    const after = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(date, '15:00'), durationMinutes: 60 }, renter.auth);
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
    const mine = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: mySpace.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);
    await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: theirSpace.id, startsAt: istIso(date, '10:00'), durationMinutes: 60 }, renter.auth);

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

describe('owner expected rates', () => {
  test('owners state what they expect to earn; required before review; only they and admins see it', async () => {
    const owner = await newOwner();
    const created = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    const id = created.body.id;
    assert.deepEqual(created.body.ownerRates, []);
    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }, owner.auth)).status, 200);
    assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()])).status, 201);

    const blocked = await sendForReview(ctx, id, { acceptTerms: true }, owner.auth);
    assert.equal(blocked.status, 400);
    assert.equal(blocked.body.error, 'rates_missing');
    assert.match(blocked.body.message, /morning, afternoon, evening/);

    const url = `/api/owner/spaces/${id}/rates`;
    const bad = [
      { rates: [{ slot: 'morning', expectedPaise: 500.5, maxDiscountPercent: 10 }] },
      { rates: [{ slot: 'morning', expectedPaise: 50_000, maxDiscountPercent: 60 }] },
      { rates: [{ slot: 'night', expectedPaise: 50_000, maxDiscountPercent: 0 }] },
      { rates: [{ slot: 'morning', expectedPaise: 50_000, maxDiscountPercent: 0 }, { slot: 'morning', expectedPaise: 60_000, maxDiscountPercent: 0 }] },
    ];
    for (const b of bad) assert.equal((await send(ctx, 'PUT', url, { ...b, acceptPricingTerms: true }, owner.auth)).status, 400, JSON.stringify(b));
    assert.equal((await send(ctx, 'PUT', url, { rates: [] }, owner.auth)).status, 400, 'the Pricing & offers terms must be accepted');

    const rates = [
      { slot: 'morning', expectedPaise: 50_000, maxDiscountPercent: 10 },
      { slot: 'afternoon', expectedPaise: 50_000, maxDiscountPercent: 10 },
      { slot: 'evening', expectedPaise: 60_000, maxDiscountPercent: 5 },
      { slot: 'full_day', expectedPaise: 320_000, maxDiscountPercent: 20 },
    ];
    const saved = await send(ctx, 'PUT', url, { rates, acceptPricingTerms: true }, owner.auth);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.ownerRates, rates);
    assert.equal(saved.body.pricePerHourPaise, undefined, 'owners still never see the customer price');

    const other = await newOwner('Other');
    assert.equal((await send(ctx, 'PUT', url, { rates, acceptPricingTerms: true }, other.auth)).status, 404);
    assert.equal(saved.body.pricingTermsAccepted, true);

    assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, owner.auth)).status, 200);
    const adminView = await get(ctx, `/api/admin/spaces/${id}`, admin.auth);
    assert.deepEqual(adminView.body.ownerRates, rates);

    // Live studio: customers never get the owner's rates.
    await ctx.db.execute("UPDATE spaces SET status = 'verified', price_per_hour_paise = 70000 WHERE id = ?", [id]);
    const pub = await get(ctx, `/api/spaces/${created.body.slug}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.ownerRates, undefined);
    assert.ok(!JSON.stringify(pub.body).includes('320000'));
    const list = await get(ctx, '/api/spaces');
    assert.ok(!JSON.stringify(list.body).includes('ownerRates'));
  });
});

describe('review conversation between owner and team', () => {
  test('submit with a note, send back with reasons, reply, re-send, approve; history visible to owner and admins only', async () => {
    const bgTeam = await createUser(ctx, 'admin', ['properties.verify']);
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    const owner = await newOwner('Meera Owner');
    const id = await submittedSpace(owner.auth);
    // submittedSpace sent it without a note; send it back and re-send with one.
    const empty = await post(ctx, `/api/admin/spaces/${id}/reject`, {}, reviewer.auth);
    assert.equal(empty.status, 400, 'a reason or a note is required');
    const bad = await post(ctx, `/api/admin/spaces/${id}/reject`, { reasons: ['not_a_reason'] }, reviewer.auth);
    assert.equal(bad.status, 400);
    const back = await post(ctx, `/api/admin/spaces/${id}/reject`, { reasons: ['photo_quality', 'blurry_images'], reason: 'Please add a photo of the changing room' }, reviewer.auth);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.status, 'draft');
    assert.match(back.body.reviewNote, /Photo quality is low\. Images are blurry or unclear\. Please add a photo of the changing room/);

    // Approve is not possible until the owner re-sends it.
    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, reviewer.auth)).status, 409);

    // The owner replies without re-sending, then re-sends with a note.
    const reply = await post(ctx, `/api/owner/spaces/${id}/notes`, { note: 'The changing room photo is coming tomorrow.' }, owner.auth);
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    assert.equal((await post(ctx, `/api/owner/spaces/${id}/notes`, { note: 'My OTP is 123456' }, owner.auth)).body.error, 'sensitive_info');
    const other = await newOwner('Other');
    assert.equal((await post(ctx, `/api/owner/spaces/${id}/notes`, { note: 'hello' }, other.auth)).status, 404);
    const resent = await sendForReview(ctx, id, { note: 'New, sharper photos uploaded.', acceptTerms: true }, owner.auth);
    assert.equal(resent.status, 200, JSON.stringify(resent.body));

    // The BG team is told it was re-sent, with the owner's note; reviewing admins see the owner's note.
    const bgBell = await get(ctx, '/api/notifications', bgTeam.auth);
    assert.ok(bgBell.body.items.some((n: { title: string; body: string }) => n.title === 'Space re-sent for BG verification' && n.body.includes('New, sharper photos uploaded.')));
    const bell = await get(ctx, '/api/notifications', reviewer.auth);
    assert.ok(bell.body.items.some((n: { title: string }) => n.title === 'New note from a space owner'));

    await ctx.db.execute('UPDATE spaces SET price_per_hour_paise = 60000 WHERE id = ?', [id]);
    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, reviewer.auth)).status, 200);

    const mine = await get(ctx, `/api/owner/spaces/${id}`, owner.auth);
    const steps = mine.body.reviewHistory.map((e: { by: string; kind: string }) => `${e.by}:${e.kind}`);
    assert.deepEqual(steps, ['owner:submitted', 'team:sent_back', 'owner:note', 'owner:submitted', 'team:approved']);
    const sentBack = mine.body.reviewHistory[1];
    assert.deepEqual(sentBack.reasons, ['photo_quality', 'blurry_images']);
    assert.equal(sentBack.text, 'Please add a photo of the changing room');
    assert.equal(mine.body.reviewHistory[3].text, 'New, sharper photos uploaded.');
    assert.ok(!JSON.stringify(mine.body.reviewHistory).includes(String(reviewer.id)), 'owners never see which staff member');

    const adminView = await get(ctx, `/api/admin/spaces/${id}`, admin.auth);
    assert.equal(adminView.body.reviewHistory.length, 5);
    // Customers never get the review conversation.
    const pub = await get(ctx, `/api/spaces/${adminView.body.slug}`);
    assert.equal(pub.body.reviewHistory, undefined);
  });
});

describe('cancellation policy is set by Elite Spaces', () => {
  test('owners cannot set it (new spaces start on moderate); admins can change it', async () => {
    const owner = await newOwner();
    assert.equal((await post(ctx, '/api/owner/spaces', { ...validSpace, cancellationPolicy: 'flexible' }, owner.auth)).status, 400);
    const created = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.cancellationPolicy, 'moderate');
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${created.body.id}`, { cancellationPolicy: 'strict' }, owner.auth)).status, 400);
    const changed = await send(ctx, 'PATCH', `/api/admin/spaces/${created.body.id}`, { cancellationPolicy: 'flexible' }, admin.auth);
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.cancellationPolicy, 'flexible');
  });
});

describe('space owner terms', () => {
  test('accepted in Details (create or edit); Send for review needs them; owners see if they accepted', async () => {
    const owner = await newOwner();
    const created = await post(ctx, '/api/owner/spaces', validSpace, owner.auth);
    const id = created.body.id;
    assert.equal(created.body.ownerTermsAccepted, false);
    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }, owner.auth)).status, 200);
    assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()])).status, 201);
    assert.equal((await setOwnerRates(ctx, id, owner.auth)).status, 200);
    const blocked = await sendForReview(ctx, id, {}, owner.auth);
    assert.equal(blocked.body.error, 'terms_not_accepted');
    const accepted = await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { acceptTerms: true }, owner.auth);
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal(accepted.body.ownerTermsAccepted, true);
    assert.equal((await sendForReview(ctx, id, {}, owner.auth)).status, 200);
    const [[row]] = (await ctx.db.query('SELECT owner_terms_version, owner_terms_accepted_at FROM spaces WHERE id = ?', [id])) as any;
    assert.ok(row.owner_terms_version && row.owner_terms_accepted_at);
    // Accepting while creating works too.
    const withTerms = await post(ctx, '/api/owner/spaces', { ...validSpace, name: 'Terms On Create', acceptTerms: true }, owner.auth);
    assert.equal(withTerms.body.ownerTermsAccepted, true);
  });
});

describe('owners change a space only while it is a draft', () => {
  test('locked after Send for review and when live; admins can still edit; editable again after a send-back', async () => {
    const owner = await newOwner();
    const id = await submittedSpace(owner.auth);
    const [[photo]] = (await ctx.db.query('SELECT id FROM space_photos WHERE space_id = ?', [id])) as any;
    const tries: [string, string, unknown][] = [
      ['PATCH', `/api/owner/spaces/${id}`, { name: 'Changed name' }],
      ['PUT', `/api/owner/spaces/${id}/hours`, { hours: fullWeek }],
      ['PUT', `/api/owner/spaces/${id}/equipment`, { equipment: [{ name: 'Mirror', quantity: 1 }] }],
      ['PUT', `/api/owner/spaces/${id}/rules`, { rules: ['No shoes'] }],
      ['PUT', `/api/owner/spaces/${id}/rates`, { rates: [{ slot: 'morning', expectedPaise: 50_000, maxDiscountPercent: 10 }, { slot: 'afternoon', expectedPaise: 50_000, maxDiscountPercent: 10 }, { slot: 'evening', expectedPaise: 60_000, maxDiscountPercent: 5 }], acceptPricingTerms: true }],
      ['PUT', `/api/owner/spaces/${id}/photos/order`, { ids: [Number(photo.id)] }],
      ['DELETE', `/api/owner/spaces/${id}/photos/${photo.id}`, undefined],
    ];
    const expectLocked = async (label: string) => {
      for (const [method, path, body] of tries) {
        const res = await send(ctx, method, path, body, owner.auth);
        assert.equal(res.body?.error, 'space_locked', `${label}: ${method} ${path} -> ${res.status}`);
      }
      assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()])).body.error, 'space_locked');
    };
    await expectLocked('in review');

    // Our team can still edit it, and the owner can still write to the team.
    assert.equal((await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { name: 'Team Fixed Name' }, admin.auth)).status, 200);
    assert.equal((await post(ctx, `/api/owner/spaces/${id}/notes`, { note: 'Please change the hours to 9-9' }, owner.auth)).status, 200);

    // Sent back: a draft again, so the owner can edit.
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/reject`, { reason: 'Please add a clearer cover photo' }, admin.auth)).status, 200);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { name: 'Owner Fixed Name' }, owner.auth)).status, 200);

    // Live: locked for the owner again, but calendar blocks and notes still work.
    await ctx.db.execute("UPDATE spaces SET status = 'verified' WHERE id = ?", [id]);
    await expectLocked('live');
    const block = await post(ctx, `/api/owner/spaces/${id}/blocks`, { startsAt: istIso(futureDate(9), '10:00'), endsAt: istIso(futureDate(9), '11:00'), reason: 'Repairs' }, owner.auth);
    assert.equal(block.status, 201, JSON.stringify(block.body));
    assert.equal((await post(ctx, `/api/owner/spaces/${id}/notes`, { note: 'New photos coming' }, owner.auth)).status, 200);
  });
});
