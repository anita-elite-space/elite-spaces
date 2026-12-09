// Phase 3a: watermarked portfolio photos and videos (rules sections 3 and 4).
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
let files: { photo: Buffer; fake: Buffer; shortVideo: Buffer; tooLong: Buffer };
let videoQueueIdle: () => Promise<void>;

/** A plain dark JPEG with GPS EXIF. Plain so the watermark is easy to detect; GPS so we can prove it is removed. */
async function plainJpeg(): Promise<Buffer> {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 40, g: 20, b: 60 } } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestCam' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 0/1' } })
    .toBuffer();
}

async function makeVideo(seconds: number): Promise<Buffer> {
  const { runFfmpeg } = await import('../src/utils/uploads');
  const out = path.join(os.tmpdir(), `elite-portfolio-${seconds}-${Date.now()}.mp4`);
  const { code, log } = await runFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x281440:s=320x240:r=5:d=${seconds}`,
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
  ({ videoQueueIdle } = await import('../src/modules/talent/portfolio'));
  files = { photo: await plainJpeg(), fake: Buffer.from('not an image at all'), shortVideo: await makeVideo(3), tooLong: await makeVideo(185) };
});
after(async () => {
  await videoQueueIdle();
  await ctx.close();
});

const profile = {
  legalName: 'Isha Bhonsle',
  firstName: 'Isha',
  category: 'dancer',
  city: 'Pune',
  headline: 'Kathak and Bollywood dancer for stage and shoots',
  bio: 'Trained in Kathak for 12 years.',
  styles: 'Kathak, Bollywood',
  languages: 'Marathi, Hindi',
  eventTypes: ['stage_show', 'wedding'],
};

async function newTalent() {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/talent/me', profile, user.auth);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { user, id: res.body.id as number, slug: res.body.slug as string };
}

/** Makes the talent visible to customers: submitted, verified, ID approved, ID Verified badge. */
async function makePublic(t: { user: { auth: Record<string, string> }; id: number }) {
  await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, t.user.auth);
  await post(ctx, `/api/admin/talent/${t.id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${t.id}/kyc`, { decision: 'approve', reason: 'Checked', idType: 'pan', idLast4: '1234' }, admin.auth);
  const b = await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
  assert.equal(b.status, 200, JSON.stringify(b.body));
}

async function upload(urlPath: string, parts: { field: string; data: Buffer; name: string; type: string }[], headers: Record<string, string>) {
  const form = new FormData();
  for (const p of parts) form.append(p.field, new Blob([p.data], { type: p.type }), p.name);
  const res = await fetch(ctx.baseUrl + urlPath, { method: 'POST', body: form, headers });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const photoPart = (n = 1) => Array.from({ length: n }, (_, i) => ({ field: 'photos', data: files.photo, name: `p${i}.jpg`, type: 'image/jpeg' }));
const videoPart = (data: Buffer) => [{ field: 'video', data, name: 'v.mp4', type: 'video/mp4' }];

describe('portfolio photos', () => {
  test('uploaded photos are watermarked, stripped of EXIF/GPS and wait for approval', async () => {
    const t = await newTalent();
    const res = await upload('/api/talent/me/photos', photoPart(2), t.user.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.length, 2);
    assert.ok(res.body.every((m: { status: string; kind: string }) => m.status === 'pending' && m.kind === 'photo'));

    const file = await fetch(`${ctx.baseUrl}/api/talent/me/media/${res.body[0].id}/file`, { headers: t.user.auth });
    assert.equal(file.status, 200);
    const stored = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(stored).metadata();
    assert.equal(meta.exif, undefined, 'EXIF/GPS must be removed');

    // The original is a flat dark colour; the bottom-right corner now holds the bright "ELITE SPACES" mark.
    const { width = 0, height = 0 } = meta;
    const corner = await sharp(stored).extract({ left: Math.round(width * 0.55), top: Math.round(height * 0.85), width: Math.round(width * 0.43), height: Math.round(height * 0.13) }).stats();
    assert.ok(corner.channels[0].max > 180, `expected a bright watermark in the corner, max red was ${corner.channels[0].max}`);
  });

  test('only real images; at most 10 photos', async () => {
    const t = await newTalent();
    const fake = await upload('/api/talent/me/photos', [{ field: 'photos', data: files.fake, name: 'x.jpg', type: 'image/jpeg' }], t.user.auth);
    assert.equal(fake.body.error, 'bad_file_type');
    assert.equal((await upload('/api/talent/me/photos', photoPart(10), t.user.auth)).status, 200);
    const eleventh = await upload('/api/talent/me/photos', photoPart(1), t.user.auth);
    assert.equal(eleventh.body.error, 'too_many_photos');
  });

  test('customers see a photo only after approval, and only while the talent is public; cover photo on the card', async () => {
    const t = await newTalent();
    await makePublic(t);
    const up = await upload('/api/talent/me/photos', photoPart(1), t.user.auth);
    const mediaId = up.body[0].id;
    const publicUrl = `${ctx.baseUrl}/api/talent/${t.slug}/media/${mediaId}`;
    assert.equal((await fetch(publicUrl)).status, 404, 'pending photos are not public');

    const reviewed = await post(ctx, `/api/admin/talent-media/${mediaId}/review`, { decision: 'approve', reason: 'Own work, no contact details' }, admin.auth);
    assert.equal(reviewed.body.status, 'approved');
    const pub = await fetch(publicUrl);
    assert.equal(pub.status, 200);
    assert.equal(pub.headers.get('content-type'), 'image/jpeg');

    const card = (await get(ctx, '/api/talent')).body.items.find((x: { id: number }) => x.id === t.id);
    assert.equal(card.coverMediaId, mediaId);
    const prof = await get(ctx, `/api/talent/${t.slug}`);
    assert.deepEqual(prof.body.portfolio.map((p: { id: number }) => p.id), [mediaId]);

    await post(ctx, `/api/admin/talent/${t.id}/suspend`, { reason: 'Paused' }, admin.auth);
    assert.equal((await fetch(publicUrl)).status, 404, 'suspended talent: files are not public');
  });

  test('talent can delete their own items; nobody else can see or delete them', async () => {
    const a = await newTalent();
    const b = await newTalent();
    const up = await upload('/api/talent/me/photos', photoPart(1), a.user.auth);
    const id = up.body[0].id;
    assert.equal((await fetch(`${ctx.baseUrl}/api/talent/me/media/${id}/file`, { headers: b.user.auth })).status, 404);
    assert.equal((await send(ctx, 'DELETE', `/api/talent/me/media/${id}`, undefined, b.user.auth)).status, 404);
    const del = await send(ctx, 'DELETE', `/api/talent/me/media/${id}`, undefined, a.user.auth);
    assert.equal(del.status, 200);
    assert.deepEqual(del.body, []);
  });

  test('admin uploads for a profile are approved straight away', async () => {
    const created = await post(ctx, '/api/admin/talent', { ...profile, consent: true }, admin.auth);
    const res = await upload(`/api/admin/talent/${created.body.id}/photos`, photoPart(1), admin.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body[0].status, 'approved');
  });
});

describe('portfolio videos', () => {
  test('a video is watermarked in the background, then reviewed; it streams with range requests', async () => {
    const t = await newTalent();
    await makePublic(t);
    const up = await upload('/api/talent/me/videos', videoPart(files.shortVideo), t.user.auth);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.equal(up.body[0].status, 'processing');
    await videoQueueIdle();

    const mine = await get(ctx, '/api/talent/me', t.user.auth);
    const video = mine.body.profile.myPortfolio.find((m: { kind: string }) => m.kind === 'video');
    assert.equal(video.status, 'pending', JSON.stringify(video));
    assert.equal(video.mimeType, 'video/mp4');
    assert.ok(video.sizeBytes > 0);

    await post(ctx, `/api/admin/talent-media/${video.id}/review`, { decision: 'approve', reason: 'Own performance' }, admin.auth);
    const url = `${ctx.baseUrl}/api/talent/${t.slug}/media/${video.id}`;
    const partial = await fetch(url, { headers: { range: 'bytes=0-99' } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), `bytes 0-99/${video.sizeBytes}`);
    assert.equal((await partial.arrayBuffer()).byteLength, 100);
    assert.equal((await fetch(url, { headers: { range: `bytes=${video.sizeBytes + 10}-` } })).status, 416);

    // The processed file is a playable mp4 of the right length.
    const { runFfmpeg } = await import('../src/utils/uploads');
    const local = path.join(os.tmpdir(), `elite-check-${Date.now()}.mp4`);
    await fs.writeFile(local, Buffer.from(await (await fetch(url)).arrayBuffer()));
    const { log } = await runFfmpeg(['-hide_banner', '-i', local]);
    await fs.rm(local, { force: true });
    assert.match(log, /Video: h264/);
    assert.match(log, /Duration: 00:00:0[34]/);
  });

  test('not a video, too long, or more than 3 videos is refused', async () => {
    const t = await newTalent();
    assert.equal((await upload('/api/talent/me/videos', videoPart(files.photo), t.user.auth)).body.error, 'bad_file_type');
    assert.equal((await upload('/api/talent/me/videos', videoPart(files.tooLong), t.user.auth)).body.error, 'video_too_long');
    for (let i = 0; i < 3; i++) assert.equal((await upload('/api/talent/me/videos', videoPart(files.shortVideo), t.user.auth)).status, 200);
    assert.equal((await upload('/api/talent/me/videos', videoPart(files.shortVideo), t.user.auth)).body.error, 'too_many_videos');
    await videoQueueIdle();
  });
});
