// Closing a space for good (owner asks, admin approves, closes after the last booking) and deleting drafts.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, testJpeg, uploadSpacePhotos, type TestContext } from './helpers';

let ctx: TestContext;
let finalizeClosures: () => Promise<number>;
before(async () => {
  ctx = await startTestApp();
  ({ finalizeClosures } = await import('../src/modules/owner/closing'));
});
after(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
async function newOwner(name = 'Close Owner') {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name }, user.auth);
  return { id: user.id, auth: bearer(res.body.accessToken) };
}
const status = async (id: number) => ((await ctx.db.query('SELECT status FROM spaces WHERE id = ?', [id])) as any)[0][0]?.status;

describe('deleting a draft', () => {
  test('only the owner, only drafts; photos go too', async () => {
    const owner = await newOwner();
    const created = await post(ctx, '/api/owner/spaces', { name: 'Draft To Delete', spaceType: 'dance', locality: 'Aundh', address: '1 Road, Pune' }, owner.auth);
    const id = created.body.id;
    assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()])).status, 201);
    const other = await newOwner('Other');
    assert.equal((await send(ctx, 'DELETE', `/api/owner/spaces/${id}`, undefined, other.auth)).status, 404);
    assert.equal((await send(ctx, 'DELETE', `/api/owner/spaces/${id}`, undefined, owner.auth)).status, 204);
    assert.equal((await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).status, 404);
    const [[p]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM space_photos WHERE space_id = ?', [id])) as any;
    assert.equal(Number(p.n), 0);

    const live = await createSpace(ctx, owner.id);
    const res = await send(ctx, 'DELETE', `/api/owner/spaces/${live.id}`, undefined, owner.auth);
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'not_draft');
  });
});

describe('closing a space', () => {
  test('owner asks -> hidden, no new bookings; cancel; decline; approve waits for upcoming bookings, then closes', async () => {
    const admin = await createUser(ctx, 'admin');
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id, { name: 'Closing Space' });
    const renter = await createUser(ctx);
    const held = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(5), '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(held.status, 201);
    assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth)).status, 200);

    const url = `/api/owner/spaces/${space.id}`;
    assert.equal((await post(ctx, `${url}/close`, { reason: 'gone' }, owner.auth)).status, 400);
    const asked = await post(ctx, `${url}/close`, { reason: 'sold', note: 'Sold on 31 Dec' }, owner.auth);
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(asked.body.status, 'closing');
    assert.equal(asked.body.closeRequest.reason, 'sold');
    assert.equal(asked.body.upcomingBookings, 1);
    assert.equal((await get(ctx, `/api/spaces/${space.slug}`)).status, 404, 'hidden from customers');
    const renter2 = await createUser(ctx);
    assert.equal((await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(6), '10:00'), durationMinutes: 60 }, renter2.auth)).status, 404, 'no new bookings');
    const bell = (await get(ctx, '/api/notifications', admin.auth)).body.items;
    assert.ok(bell.some((n: { title: string }) => n.title === 'Owner wants to close a space'));

    // Owner changes their mind, then asks again; admin declines; owner asks again; admin approves.
    assert.equal((await post(ctx, `${url}/close/cancel`, {}, owner.auth)).body.status, 'verified');
    assert.equal((await post(ctx, `${url}/close`, { reason: 'not_renting' }, owner.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/close/decline`, {}, admin.auth)).status, 400, 'a reason is needed');
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/close/approve`, {}, reviewer.auth)).status, 403, 'needs studios.manage');
    const declined = await post(ctx, `/api/admin/spaces/${space.id}/close/decline`, { reason: 'Please finish the December bookings first' }, admin.auth);
    assert.equal(declined.body.status, 'verified');
    assert.equal((await post(ctx, `${url}/close`, { reason: 'sold' }, owner.auth)).status, 200);
    const approved = await post(ctx, `/api/admin/spaces/${space.id}/close/approve`, {}, admin.auth);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.status, 'closing', 'waits for the upcoming booking');
    assert.ok(approved.body.closeRequest.approvedAt);
    assert.equal((await post(ctx, `${url}/close/cancel`, {}, owner.auth)).body.error, 'close_approved');

    await finalizeClosures();
    assert.equal(await status(space.id), 'closing', 'the booking is still ahead');
    await ctx.db.execute('UPDATE bookings SET starts_at = UTC_TIMESTAMP() - INTERVAL 2 HOUR, ends_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE public_id = ?', [held.body.id]);
    await finalizeClosures();
    assert.equal(await status(space.id), 'closed');

    const mine = await get(ctx, url, owner.auth);
    const kinds = mine.body.reviewHistory.map((e: { kind: string }) => e.kind);
    assert.deepEqual(kinds, ['close_requested', 'close_cancelled', 'close_requested', 'close_declined', 'close_requested', 'close_approved', 'closed']);
    assert.ok((await get(ctx, '/api/notifications', owner.auth)).body.items.some((n: { title: string }) => n.title === 'Space closed'));
    assert.equal((await post(ctx, `${url}/close`, { reason: 'sold' }, owner.auth)).body.error, 'already_closing');
  });

  test('with no bookings ahead, approval closes it at once; drafts must be deleted instead', async () => {
    const admin = await createUser(ctx, 'admin');
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/close`, { reason: 'other' }, owner.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/close/approve`, {}, admin.auth)).body.status, 'closed');
    const draft = await createSpace(ctx, owner.id, { status: 'draft' });
    assert.equal((await post(ctx, `/api/owner/spaces/${draft.id}/close`, { reason: 'other' }, owner.auth)).body.error, 'is_draft');
  });
});
