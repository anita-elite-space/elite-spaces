// In-app notifications (the bell) and team-started support chats ("Message owner").
// Rules: owners get first name + booking code only (no amounts, no contact details); every user sees only their own.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, setOwnerRates, startTestApp, testJpeg, uploadSpacePhotos, type TestContext, markPropertyVerified, sendForReview } from './helpers';

let ctx: TestContext;
let autoDeclineOverdue: () => Promise<number>;
let processRefunds: () => Promise<unknown>;

before(async () => {
  ctx = await startTestApp();
  ({ autoDeclineOverdue } = await import('../src/modules/owner/service'));
  ({ processRefunds } = await import('../src/modules/payments/service'));
});
after(async () => {
  await ctx.close();
});

type Auth = Record<string, string>;
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function bell(auth: Auth): Promise<{ kind: string; title: string; body: string; link: string | null; read: boolean }[]> {
  const res = await get(ctx, '/api/notifications', auth);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.items;
}

async function newOwner(name = 'Ravi Studiowala') {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name }, user.auth);
  assert.equal(res.status, 200);
  return { id: user.id, auth: bearer(res.body.accessToken) };
}

let day = 20;
/** A studio of a new owner and a paid booking by "Asha Customer" (instant or waiting for the owner). */
async function paidBooking(instant: boolean) {
  const owner = await newOwner();
  const space = await createSpace(ctx, owner.id, { name: 'Bell Test Studio' });
  await ctx.db.execute('UPDATE spaces SET instant_book = ? WHERE id = ?', [instant ? 1 : 0, space.id]);
  const renter = await createUser(ctx);
  await ctx.db.execute("UPDATE users SET name = 'Asha Customer' WHERE id = ?", [renter.id]);
  const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(futureDate(day++), '10:00'), durationMinutes: 60 }, renter.auth);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  const paid = await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth);
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  return { owner, renter, id: held.body.id as string };
}

/** Owner notifications must never leak money or the customer's contact details. */
function assertOwnerSafe(items: unknown[], renterPhoneDigits?: string) {
  const raw = JSON.stringify(items);
  assert.ok(!raw.includes('₹') && !/paise|amount/i.test(raw), 'no amounts');
  assert.ok(!raw.includes('Customer'), 'no surname');
  assert.ok(!raw.includes('+91'), 'no phone');
  if (renterPhoneDigits) assert.ok(!raw.includes(renterPhoneDigits), 'no phone digits');
}

describe('studio review requests', () => {
  test('when an owner sends a studio for review, the BG team is notified; the answer goes back to the owner', async () => {
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    const bgTeam = await createUser(ctx, 'admin', ['properties.verify']);
    const other = await createUser(ctx, 'admin', ['support.manage']);
    const owner = await newOwner();
    const created = await post(ctx, '/api/owner/spaces', {
      name: 'Review Bell Studio', description: 'Mirrors and a wooden floor.', spaceType: 'dance', areaSqft: 700, capacity: 20, accessNote: 'Key at the reception desk.', locality: 'Aundh', pincode: '411007', address: '1 Bell Road, Pune',
    }, owner.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.id;
    const week = Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: '08:00', close: '21:00' }));
    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: week }, owner.auth)).status, 200);
    assert.equal((await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, owner.auth, [await testJpeg()])).status, 201);
    assert.equal((await setOwnerRates(ctx, id, owner.auth)).status, 200);
    assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, owner.auth)).status, 200);

    // The BG team checks it first; final approvers are told only once the BG team sends it forward.
    const mine = (await bell(bgTeam.auth)).filter((n) => n.link === `/admin/properties/${id}`);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].kind, 'space_submitted');
    assert.match(mine[0].body, /Ravi Studiowala sent "Review Bell Studio" for review/);
    assert.equal((await bell(reviewer.auth)).length, 0, 'final approvers wait for the BG team');
    assert.equal((await bell(other.auth)).filter((n) => n.link === `/admin/properties/${id}`).length, 0, 'only the BG team');
    assert.equal((await bell(owner.auth)).length, 0);

    assert.equal((await post(ctx, `/api/admin/spaces/${id}/reject`, { reason: 'Please add a clearer cover photo' }, reviewer.auth)).status, 200);
    let owners = await bell(owner.auth);
    assert.equal(owners[0].kind, 'space_sent_back');
    assert.match(owners[0].body, /clearer cover photo/);
    assert.equal(owners[0].link, `/owner/studios/${id}#review-history`);

    assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, owner.auth)).status, 200);
    await ctx.db.execute('UPDATE spaces SET price_per_hour_paise = 60000 WHERE id = ?', [id]);
    await markPropertyVerified(ctx, id);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, reviewer.auth)).status, 200);
    owners = await bell(owner.auth);
    assert.equal(owners[0].kind, 'space_approved');
    assert.equal((await bell(bgTeam.auth)).filter((n) => n.link === `/admin/properties/${id}`).length, 2, 'second review request too');
  });
});

describe('booking notifications', () => {
  test('a paid request rings the owner (first name + code only); approving tells the customer', async () => {
    const b = await paidBooking(false);
    const owners = await bell(b.owner.auth);
    assert.equal(owners.length, 1);
    assert.equal(owners[0].kind, 'booking_request');
    assert.equal(owners[0].link, '/owner/bookings?tab=requests');
    assert.match(owners[0].body, /^Asha \(ES-[0-9A-F]{6}\) wants .+ Please answer by /);
    assertOwnerSafe(owners);
    assert.equal((await get(ctx, '/api/notifications/unread', b.owner.auth)).body.unread, 1);

    assert.equal((await post(ctx, `/api/owner/bookings/${b.id}/approve`, {}, b.owner.auth)).status, 200);
    const customer = await bell(b.renter.auth);
    assert.equal(customer[0].kind, 'booking_approved');
    assert.equal(customer[0].link, `/bookings/${b.id}`);

    // Reading marks everything read, only for me.
    assert.equal((await post(ctx, '/api/notifications/read', {}, b.owner.auth)).status, 200);
    assert.equal((await get(ctx, '/api/notifications/unread', b.owner.auth)).body.unread, 0);
    assert.equal((await bell(b.owner.auth))[0].read, true);
    assert.equal((await get(ctx, '/api/notifications/unread', b.renter.auth)).body.unread, 1);
    assert.equal((await get(ctx, '/api/notifications')).status, 401, 'sign-in required');
  });

  test('instant booking, customer cancellation, decline, refund and automatic decline', async () => {
    const instant = await paidBooking(true);
    assert.equal((await bell(instant.owner.auth))[0].kind, 'booking_new');
    const preview = await get(ctx, `/api/bookings/${instant.id}/cancel-preview`, instant.renter.auth);
    const cancelled = await post(ctx, `/api/bookings/${instant.id}/cancel`, { expectedRefundPaise: preview.body.refundPaise }, instant.renter.auth);
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    const ownerItems = await bell(instant.owner.auth);
    assert.equal(ownerItems[0].kind, 'booking_cancelled');
    assertOwnerSafe(ownerItems);

    const declined = await paidBooking(false);
    assert.equal((await post(ctx, `/api/owner/bookings/${declined.id}/decline`, { reason: 'Floor repairs' }, declined.owner.auth)).status, 200);
    assert.equal((await bell(declined.renter.auth))[0].kind, 'booking_declined');
    await processRefunds();
    const refund = (await bell(declined.renter.auth))[0];
    assert.equal(refund.kind, 'refund_sent');
    assert.match(refund.body, /^₹600 for ES-/, 'customers see their own refund amount');

    const late = await paidBooking(false);
    await ctx.db.execute('UPDATE bookings SET owner_respond_by = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE public_id = ?', [late.id]);
    await autoDeclineOverdue();
    assert.equal((await bell(late.owner.auth))[0].kind, 'booking_auto_declined');
    assert.equal((await bell(late.renter.auth))[0].kind, 'booking_declined');
    assertOwnerSafe(await bell(late.owner.auth));
  });

  test('a new review reaches the owner (stars only, no customer details)', async () => {
    const b = await paidBooking(true);
    await ctx.db.execute("UPDATE bookings SET status = 'completed', starts_at = UTC_TIMESTAMP() - INTERVAL 2 HOUR, ends_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE public_id = ?", [b.id]);
    const review = await post(ctx, '/api/reviews', { bookingId: b.id, rating: 5, comment: 'Lovely floor' }, b.renter.auth);
    assert.equal(review.status, 201, JSON.stringify(review.body));
    const items = await bell(b.owner.auth);
    assert.equal(items[0].kind, 'review_new');
    assert.equal(items[0].title, 'New 5-star review');
    assertOwnerSafe(items);
  });
});

describe('team-started support chats ("Message owner")', () => {
  test('the team writes first; the owner sees the chat, gets one bell item and can reply', async () => {
    const admin = await createUser(ctx, 'admin', ['support.manage']);
    const owner = await newOwner();
    const start = await post(ctx, '/api/admin/support/start', { userId: owner.id, topic: 'studio', message: 'Hi Ravi, could you add a photo of the changing room?' }, admin.auth);
    assert.equal(start.status, 201, JSON.stringify(start.body));

    const chats = await get(ctx, '/api/support/conversations', owner.auth);
    const chat = chats.body.items.find((c: { id: number }) => c.id === start.body.id);
    assert.ok(chat);
    assert.equal(chat.startedBy, 'support');
    assert.equal(chat.unread, 1);
    const opened = await get(ctx, `/api/support/conversations/${start.body.id}`, owner.auth);
    assert.equal(opened.body.messages[0].sender, 'support');
    assert.equal(opened.body.messages[0].staffName, undefined, 'customers never see the staff name');

    // More replies while the first is unread stay one bell item.
    assert.equal((await post(ctx, `/api/admin/support/${start.body.id}/messages`, { message: 'Also the parking details please.' }, admin.auth)).status, 201);
    const items = (await bell(owner.auth)).filter((n) => n.kind === 'support_reply');
    assert.equal(items.length, 1);
    assert.equal(items[0].link, `/me/support/${start.body.id}`);

    assert.equal((await post(ctx, `/api/support/conversations/${start.body.id}/messages`, { message: 'Sure, will do today.' }, owner.auth)).status, 201);
    const inbox = await get(ctx, '/api/admin/support?filter=mine', admin.auth);
    assert.ok(inbox.body.items.some((c: { id: number; waitingForUs: boolean }) => c.id === start.body.id && c.waitingForUs));
    const [audits] = (await ctx.db.query("SELECT 1 FROM audit_log WHERE action = 'support_start' AND actor_id = ?", [admin.id])) as any;
    assert.equal(audits.length, 1);
  });

  test('needs support.manage, refuses secrets, other admins and unknown users', async () => {
    const admin = await createUser(ctx, 'admin', ['support.manage']);
    const noPerm = await createUser(ctx, 'admin', ['studios.review']);
    const owner = await newOwner();
    const body = { userId: owner.id, topic: 'studio', message: 'Hello from the team' };
    assert.equal((await post(ctx, '/api/admin/support/start', body, noPerm.auth)).status, 403);
    assert.equal((await post(ctx, '/api/admin/support/start', body, owner.auth)).status, 403);
    assert.equal((await post(ctx, '/api/admin/support/start', { ...body, message: 'Your OTP is 123456' }, admin.auth)).body.error, 'sensitive_info');
    assert.equal((await post(ctx, '/api/admin/support/start', { ...body, userId: noPerm.id }, admin.auth)).body.error, 'user_is_admin');
    assert.equal((await post(ctx, '/api/admin/support/start', { ...body, userId: 999_999_999 }, admin.auth)).status, 404);
  });
});
