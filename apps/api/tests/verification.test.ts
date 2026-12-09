// Phase 3b: ID + selfie, audition video and social-media ownership (rules sections 4, 5 and 18).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { createUser, get, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;
let files: { photo: Buffer; fake: Buffer; shortVideo: Buffer; longVideo: Buffer };

/** Builds a small JPEG with GPS data in its EXIF, to prove we strip it. */
async function jpegWithGps(): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 40, b: 120 } } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestCam', Model: 'Location Leaker' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 0/1' } })
    .toBuffer();
}

/** Short test videos made with the bundled ffmpeg. */
async function makeVideo(seconds: number): Promise<Buffer> {
  const { runFfmpeg } = await import('../src/utils/uploads');
  const out = path.join(os.tmpdir(), `elite-test-${seconds}-${Date.now()}.mp4`);
  const { code, log } = await runFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=purple:s=64x48:r=5:d=${seconds}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out,
  ]);
  assert.equal(code, 0, log);
  const buf = await fs.readFile(out);
  await fs.rm(out, { force: true });
  return buf;
}

before(async () => {
  await fs.rm(path.resolve('storage-test'), { recursive: true, force: true });
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
  files = {
    photo: await jpegWithGps(),
    fake: Buffer.from('this is not really an image'),
    shortVideo: await makeVideo(3),
    longVideo: await makeVideo(100),
  };
});
after(async () => {
  await ctx.close();
});

const profile = {
  legalName: 'Kavya Ranade',
  firstName: 'Kavya',
  category: 'singer',
  city: 'Pune',
  headline: 'Live singer for weddings and corporate events',
  bio: 'Hindustani classical training, Bollywood and acoustic sets.',
  styles: 'Bollywood, acoustic, ghazal',
  languages: 'Marathi, Hindi',
  eventTypes: ['wedding', 'corporate'],
};

async function newTalent() {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/talent/me', profile, user.auth);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { user, id: res.body.id as number, slug: res.body.slug as string };
}

/** multipart/form-data POST, like a browser form with files. */
async function upload(urlPath: string, fields: Record<string, string>, fileParts: Record<string, { data: Buffer; name: string; type: string }>, headers: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const [k, f] of Object.entries(fileParts)) form.append(k, new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(ctx.baseUrl + urlPath, { method: 'POST', body: form, headers });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const kycFiles = () => ({
  idFront: { data: files.photo, name: 'pan.jpg', type: 'image/jpeg' },
  selfie: { data: files.photo, name: 'selfie.jpg', type: 'image/jpeg' },
});

describe('ID and selfie', () => {
  test('upload needs sign-in, a real image, and only the last 4 characters of the ID', async () => {
    const { user } = await newTalent();
    assert.equal((await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1234' }, kycFiles(), {})).status, 401);

    const fake = await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1234' }, {
      idFront: { data: files.fake, name: 'pan.jpg', type: 'image/jpeg' },
      selfie: { data: files.photo, name: 'selfie.jpg', type: 'image/jpeg' },
    }, user.auth);
    assert.equal(fake.body.error, 'bad_file_type', 'a renamed text file is refused');

    const full = await upload('/api/talent/me/kyc', { idType: 'aadhaar_masked', idLast4: '1234 5678 9012' }, kycFiles(), user.auth);
    assert.equal(full.status, 400, 'a full ID number is refused');

    const noSelfie = await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1234' }, { idFront: kycFiles().idFront }, user.auth);
    assert.equal(noSelfie.body.error, 'files_missing');
  });

  test('a stored photo has no EXIF/GPS data; only admins with talent.kyc can open it; every view is audited', async () => {
    const { user, id } = await newTalent();
    const res = await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: 'ab1c' }, kycFiles(), user.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.kyc, { status: 'pending', idType: 'pan', idLast4: 'AB1C', note: null });

    const v = await get(ctx, `/api/admin/talent/${id}/verification`, admin.auth);
    const selfie = v.body.media.find((m: { kind: string }) => m.kind === 'selfie');
    assert.ok(selfie && selfie.mimeType === 'image/jpeg');

    const fileRes = await fetch(`${ctx.baseUrl}/api/admin/talent-media/${selfie.id}/file`, { headers: admin.auth });
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('cache-control'), 'no-store, private');
    const meta = await sharp(Buffer.from(await fileRes.arrayBuffer())).metadata();
    assert.equal(meta.exif, undefined, 'EXIF (camera and GPS location) must be removed');

    const [rows] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'talent_media_view' AND entity_id = ?", [selfie.id])) as any;
    assert.equal(Number(rows[0].n), 1);

    const manager = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await fetch(`${ctx.baseUrl}/api/admin/talent-media/${selfie.id}/file`, { headers: manager.auth })).status, 403);
    assert.equal((await fetch(`${ctx.baseUrl}/api/admin/talent-media/${selfie.id}/file`, { headers: user.auth })).status, 403);
  });

  test('approve or reject with a reason; ID Verified badge needs the approved ID', async () => {
    const { user, id } = await newTalent();
    await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1111' }, kycFiles(), user.auth);
    assert.equal((await post(ctx, `/api/talent/me/submit`, { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth)).status, 200);
    await post(ctx, `/api/admin/talent/${id}/verify`, {}, admin.auth);

    const blocked = await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'id_verified', reason: 'Looks fine' }, admin.auth);
    assert.equal(blocked.body.error, 'badge_requirements');

    const rejected = await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'reject', reason: 'Selfie does not match the ID photo' }, admin.auth);
    assert.equal(rejected.body.kyc.status, 'rejected');
    const mine = await get(ctx, '/api/talent/me', user.auth);
    assert.equal(mine.body.profile.verification.kyc.note, 'Selfie does not match the ID photo');

    // Re-upload, then approve.
    await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '2222' }, kycFiles(), user.auth);
    const approved = await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'PAN and selfie match' }, admin.auth);
    assert.equal(approved.body.kyc.status, 'approved');
    assert.ok(approved.body.media.filter((m: { kind: string }) => m.kind !== 'audition').every((m: { status: string }) => m.status === 'approved'));
    assert.equal((await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'id_verified', reason: 'PAN and selfie match' }, admin.auth)).status, 200);

    const again = await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '3333' }, kycFiles(), user.auth);
    assert.equal(again.body.error, 'kyc_already_approved');
  });

  test('only admins with talent.kyc decide the ID check', async () => {
    const { user, id } = await newTalent();
    await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1111' }, kycFiles(), user.auth);
    const manager = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'ok ok' }, manager.auth)).status, 403);
  });
});

describe('audition video', () => {
  test('a short video is accepted with its length; too long or not a video is refused', async () => {
    const { user, id } = await newTalent();
    const notVideo = await upload('/api/talent/me/audition', {}, { video: { data: files.photo, name: 'a.mp4', type: 'video/mp4' } }, user.auth);
    assert.equal(notVideo.body.error, 'bad_file_type');

    const tooLong = await upload('/api/talent/me/audition', {}, { video: { data: files.longVideo, name: 'long.mp4', type: 'video/mp4' } }, user.auth);
    assert.equal(tooLong.body.error, 'audition_too_long');

    const ok = await upload('/api/talent/me/audition', {}, { video: { data: files.shortVideo, name: 'audition.mp4', type: 'video/mp4' } }, user.auth);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.audition.status, 'pending');

    const v = await get(ctx, `/api/admin/talent/${id}/verification`, admin.auth);
    const audition = v.body.media.find((m: { kind: string }) => m.kind === 'audition');
    assert.ok(audition.durationSeconds >= 3 && audition.durationSeconds <= 4);
    assert.equal((await post(ctx, `/api/admin/talent/${id}/audition`, { decision: 'approve', reason: 'Strong vocals' }, admin.auth)).body.audition.status, 'approved');
  });
});

describe('social media ownership', () => {
  test('code is generated once; handle stays private; Pro needs ID + audition + social', async () => {
    const { user, id, slug } = await newTalent();
    const code1 = await post(ctx, '/api/talent/me/social/code', {}, user.auth);
    assert.match(code1.body.social.code, /^ELITE-[A-HJ-NP-Z2-9]{5}$/);
    const code2 = await post(ctx, '/api/talent/me/social/code', {}, user.auth);
    assert.equal(code2.body.social.code, code1.body.social.code);

    const sent = await post(ctx, '/api/talent/me/social', { platform: 'instagram', handle: '@kavya.sings' }, user.auth);
    assert.equal(sent.body.social.status, 'pending');
    assert.equal(sent.body.social.handle, 'kavya.sings');

    // Everything for Pro, step by step.
    await upload('/api/talent/me/kyc', { idType: 'pan', idLast4: '1234' }, kycFiles(), user.auth);
    await upload('/api/talent/me/audition', {}, { video: { data: files.shortVideo, name: 'a.mp4', type: 'video/mp4' } }, user.auth);
    await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth);
    await post(ctx, `/api/admin/talent/${id}/verify`, {}, admin.auth);
    await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'ID ok' }, admin.auth);
    await post(ctx, `/api/admin/talent/${id}/audition`, { decision: 'approve', reason: 'Great' }, admin.auth);
    const early = await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'pro', reason: 'Almost' }, admin.auth);
    assert.match(early.body.message, /social media ownership/);
    assert.match(early.body.message, /portfolio/);
    await post(ctx, `/api/admin/talent/${id}/social`, { decision: 'approve', reason: 'Code seen in bio' }, admin.auth);
    const photos = await upload('/api/talent/me/photos', {}, { photos: { data: files.photo, name: 'p.jpg', type: 'image/jpeg' } }, user.auth);
    assert.equal(photos.status, 200, JSON.stringify(photos.body));
    await post(ctx, `/api/admin/talent-media/${photos.body[0].id}/review`, { decision: 'approve', reason: 'Own work' }, admin.auth);
    assert.equal((await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'pro', reason: 'All checks done' }, admin.auth)).body.badge, 'pro');

    // Public profile: no verification data, no handle, no code.
    const pub = await get(ctx, `/api/talent/${slug}`);
    assert.equal(pub.status, 200);
    const text = JSON.stringify(pub.body);
    for (const secret of ['kavya.sings', 'ELITE-', 'verification', 'idLast4', '1234', 'Ranade']) assert.ok(!text.includes(secret), secret);
  });

  test('admin-created profiles can have their ID approved offline with type and last 4', async () => {
    const created = await post(ctx, '/api/admin/talent', { ...profile, legalName: 'Offline Person', firstName: 'Offline', consent: true, startingPricePaise: null }, admin.auth);
    const id = created.body.id;
    const missing = await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'Seen in person' }, admin.auth);
    assert.equal(missing.body.error, 'id_details_required');
    const ok = await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'Seen in person', idType: 'passport', idLast4: 'Z9Y8' }, admin.auth);
    assert.deepEqual(ok.body.kyc, { status: 'approved', idType: 'passport', idLast4: 'Z9Y8', note: 'Seen in person' });
  });
});
