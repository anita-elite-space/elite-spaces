// Profile and account deletion (CLAUDE.md rule 7: 18+, in-app deletion; DPDP Act; 14-day grace period).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, TEST_CODE, TEST_PHONE, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;
let purgeDueAccounts: () => Promise<number>;

before(async () => {
  await fs.rm(path.resolve('storage-test'), { recursive: true, force: true });
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
  ({ purgeDueAccounts } = await import('../src/modules/users/service'));
});
after(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Signs in with the fixed test phone (OTP), like the app does. */
async function signInTestPhone() {
  await post(ctx, '/api/auth/otp/request', { phone: TEST_PHONE });
  const res = await post(ctx, '/api/auth/otp/verify', { phone: TEST_PHONE, code: TEST_CODE });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body as { accessToken: string; refreshToken: string; user: { id: number; deletionCancelled: boolean } };
}

/** Moves the deletion request back in time, as if the grace period had passed. */
const pastGrace = (userId: number) =>
  ctx.db.execute('UPDATE users SET deletion_requested_at = UTC_TIMESTAMP() - INTERVAL 15 DAY WHERE id = ?', [userId]);

const del = (headers: Record<string, string>, confirm = 'DELETE') => send(ctx, 'DELETE', '/api/users/me', { confirm }, headers);

const talentProfile = {
  legalName: 'Rhea Gokhale',
  firstName: 'Rhea',
  category: 'singer',
  city: 'Pune',
  headline: 'Live singer for weddings and parties',
  bio: 'Bollywood and acoustic.',
  styles: 'Bollywood, acoustic',
  languages: 'Marathi, Hindi',
  eventTypes: ['wedding'],
};

describe('profile', () => {
  test('signing in records the 18+ confirmation; name, email and language can be edited', async () => {
    const session = await signInTestPhone();
    const me = await get(ctx, '/api/users/me', bearer(session.accessToken));
    assert.ok(me.body.ageConfirmedAt, '18+ confirmation is recorded at sign-in');

    const upd = await send(ctx, 'PATCH', '/api/users/me', { name: 'Asha Kulkarni', email: 'asha@example.com', language: 'mr' }, bearer(session.accessToken));
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    assert.deepEqual({ name: upd.body.name, email: upd.body.email, language: upd.body.language }, { name: 'Asha Kulkarni', email: 'asha@example.com', language: 'mr' });

    assert.equal((await send(ctx, 'PATCH', '/api/users/me', { email: 'not-an-email' }, bearer(session.accessToken))).status, 400);
    assert.equal((await send(ctx, 'PATCH', '/api/users/me', { phone: '9999999999' }, bearer(session.accessToken))).status, 400, 'phone cannot be changed here');
    const cleared = await send(ctx, 'PATCH', '/api/users/me', { email: '' }, bearer(session.accessToken));
    assert.equal(cleared.body.email, null);
  });
});

describe('account deletion', () => {
  test('needs DELETE typed; admins cannot delete themselves; upcoming bookings block it', async () => {
    const user = await createUser(ctx, 'renter');
    assert.equal((await del(user.auth, 'delete')).status, 400);
    assert.equal((await del(admin.auth)).body.error, 'admin_cannot_delete');

    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const date = futureDate(5);
    await ctx.db.execute(
      `INSERT INTO bookings (public_id, renter_id, space_id, starts_at, ends_at, duration_minutes, amount_paise, status)
       VALUES (UUID(), ?, ?, ?, ?, 60, 60000, 'confirmed')`,
      [user.id, space.id, new Date(istIso(date, '10:00')), new Date(istIso(date, '11:00'))],
    );
    assert.equal((await del(user.auth)).body.error, 'upcoming_bookings');
    assert.equal((await del(owner.auth)).body.error, 'studio_bookings');
  });

  test('request: signed out everywhere, held slot released, studio and talent hidden; signing in again cancels it', async () => {
    const session = await signInTestPhone();
    const auth = bearer(session.accessToken);
    const userId = session.user.id;

    // A held slot, a live studio of their own (as owner) and a public talent profile.
    await ctx.db.execute("UPDATE users SET role = 'owner' WHERE id = ?", [userId]);
    const ownSpace = await createSpace(ctx, userId);
    const otherOwner = await createUser(ctx, 'owner');
    const other = await createSpace(ctx, otherOwner.id);
    const hold = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: other.id, startsAt: istIso(futureDate(3), '10:00'), durationMinutes: 60 }, auth);
    assert.equal(hold.status, 201, JSON.stringify(hold.body));
    const talent = await post(ctx, '/api/talent/me', talentProfile, auth);
    assert.equal(talent.status, 201, JSON.stringify(talent.body));
    const { CONDUCT_VERSION } = await import('@elite/shared');
    assert.equal((await post(ctx, '/api/users/me/conduct', { version: CONDUCT_VERSION }, auth)).status, 200);
    await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, auth);
    await post(ctx, `/api/admin/talent/${talent.body.id}/verify`, {}, admin.auth);
    await post(ctx, `/api/admin/talent/${talent.body.id}/kyc`, { decision: 'approve', reason: 'ID checked', idType: 'pan', idLast4: '1234' }, admin.auth);
    await send(ctx, 'PUT', `/api/admin/talent/${talent.body.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
    assert.equal((await get(ctx, `/api/talent/${talent.body.slug}`)).status, 200);

    const req = await del(auth);
    assert.equal(req.status, 200, JSON.stringify(req.body));
    const days = (new Date(req.body.deleteAfter).getTime() - Date.now()) / 86_400_000;
    assert.ok(days > 13.9 && days < 14.1, `deletion due in 14 days, got ${days}`);

    assert.equal((await post(ctx, '/api/auth/refresh', { refreshToken: session.refreshToken })).status, 401, 'signed out everywhere');
    assert.equal((await get(ctx, '/api/users/me', auth)).status, 401);
    const [held] = (await ctx.db.query('SELECT status FROM bookings WHERE public_id = ?', [hold.body.id])) as any;
    assert.equal(held[0].status, 'cancelled');
    const [slots] = (await ctx.db.query('SELECT COUNT(*) AS n FROM booking_slots b JOIN bookings k ON k.id = b.booking_id WHERE k.public_id = ?', [hold.body.id])) as any;
    assert.equal(Number(slots[0].n), 0, 'held slots are free again');
    assert.equal((await get(ctx, `/api/spaces/${ownSpace.id}`)).status, 404, 'their studio is hidden');
    assert.equal((await get(ctx, `/api/talent/${talent.body.slug}`)).status, 404, 'their talent profile is hidden');

    // Coming back within 14 days cancels the deletion and restores what was hidden.
    const back = await signInTestPhone();
    assert.equal(back.user.deletionCancelled, true);
    assert.equal((await get(ctx, '/api/users/me', bearer(back.accessToken))).status, 200);
    assert.equal((await get(ctx, `/api/spaces/${ownSpace.id}`)).status, 200);
    assert.equal((await get(ctx, `/api/talent/${talent.body.slug}`)).status, 200);
  });

  test('after 14 days: personal data and files are removed, records stay, the number can sign up fresh', async () => {
    const session = await signInTestPhone();
    const auth = bearer(session.accessToken);
    const userId = session.user.id;
    await send(ctx, 'PATCH', '/api/users/me', { name: 'Leaving Person', email: 'leaving@example.com' }, auth);

    // Their talent profile may already exist from the previous test; create it if not.
    let mine = (await get(ctx, '/api/talent/me', auth)).body.profile;
    if (!mine) mine = (await post(ctx, '/api/talent/me', talentProfile, auth)).body;
    const photo = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#203040' } }).jpeg().toBuffer();
    const form = new FormData();
    form.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
    const up = await fetch(`${ctx.baseUrl}/api/talent/me/photos`, { method: 'POST', body: form, headers: auth });
    assert.equal(up.status, 200);
    const [mediaRows] = (await ctx.db.query('SELECT storage_key FROM talent_media WHERE talent_id = ?', [mine.id])) as any;
    const storedFile = path.resolve('storage-test', ...String(mediaRows[0].storage_key).split('/'));
    await fs.access(storedFile);

    // A past booking (a record we must keep) and an enquiry they wrote.
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    await ctx.db.execute(
      `INSERT INTO bookings (public_id, renter_id, space_id, starts_at, ends_at, duration_minutes, amount_paise, status)
       VALUES ('11111111-2222-3333-4444-555555555555', ?, ?, UTC_TIMESTAMP() - INTERVAL 3 DAY, UTC_TIMESTAMP() - INTERVAL 3 DAY + INTERVAL 1 HOUR, 60, 60000, 'completed')`,
      [userId, space.id],
    );

    assert.equal((await del(auth)).status, 200);
    assert.equal(await purgeDueAccounts(), 0, 'nothing is removed during the grace period');
    await pastGrace(userId);
    assert.equal(await purgeDueAccounts(), 1);

    const [[u]] = (await ctx.db.query('SELECT phone, name, email, is_active, deleted_at FROM users WHERE id = ?', [userId])) as any;
    assert.deepEqual({ phone: u.phone, name: u.name, email: u.email, active: u.is_active }, { phone: `x${userId}`, name: null, email: null, active: 0 });
    assert.ok(u.deleted_at);
    const [[t]] = (await ctx.db.query('SELECT status, name, first_name, contact_phone, bio FROM talent_profiles WHERE id = ?', [mine.id])) as any;
    assert.deepEqual(t, { status: 'closed', name: 'Deleted account', first_name: 'Deleted', contact_phone: null, bio: null });
    await assert.rejects(fs.access(storedFile), 'uploaded files are deleted from storage');
    const [[media]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM talent_media WHERE talent_id = ?', [mine.id])) as any;
    assert.equal(Number(media.n), 0);
    const [[booking]] = (await ctx.db.query("SELECT renter_id FROM bookings WHERE public_id = '11111111-2222-3333-4444-555555555555'")) as any;
    assert.equal(Number(booking.renter_id), userId, 'booking records stay (without name or phone)');

    // The same number can sign up again as a brand-new, empty account.
    const fresh = await signInTestPhone();
    assert.notEqual(fresh.user.id, userId);
    const me = await get(ctx, '/api/users/me', bearer(fresh.accessToken));
    assert.equal(me.body.name, null);
    assert.equal((await get(ctx, '/api/talent/me', bearer(fresh.accessToken))).body.profile, null);
  });

  test('a blocked talent who deletes their account cannot register as talent again with the same number', async () => {
    const session = await signInTestPhone();
    const auth = bearer(session.accessToken);
    let mine = (await get(ctx, '/api/talent/me', auth)).body.profile;
    if (!mine) mine = (await post(ctx, '/api/talent/me', talentProfile, auth)).body;
    await post(ctx, `/api/admin/talent/${mine.id}/block`, { reason: 'Took a customer off-platform' }, admin.auth);

    assert.equal((await del(auth)).status, 200);
    await pastGrace(session.user.id);
    await purgeDueAccounts();

    const [[fp]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM blocked_talent_phones')) as any;
    assert.equal(Number(fp.n), 1);
    const [[raw]] = (await ctx.db.query('SELECT phone_hash FROM blocked_talent_phones')) as any;
    assert.ok(!String(raw.phone_hash).includes('9000099999'), 'only a fingerprint is kept, not the number');

    const again = await signInTestPhone();
    const res = await post(ctx, '/api/talent/me', talentProfile, bearer(again.accessToken));
    assert.equal(res.body.error, 'talent_phone_blocked');
  });
});
