// Showcase feed (rules section 20): short (<= 60 s) approved watermarked videos of public talent; likes and saves.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { createUser, get, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;
let videoQueueIdle: () => Promise<void>;
let clips: { short: Buffer; long: Buffer };

async function makeVideo(seconds: number): Promise<Buffer> {
  const { runFfmpeg } = await import('../src/utils/uploads');
  const out = path.join(os.tmpdir(), `elite-showcase-${seconds}-${Date.now()}.mp4`);
  const { code, log } = await runFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x402060:s=160x284:r=2:d=${seconds}`,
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
  clips = { short: await makeVideo(3), long: await makeVideo(65) };
});
after(async () => {
  await videoQueueIdle();
  await ctx.close();
});

/** A public talent with one approved video of the given clip. Returns the talent and the video id. */
async function talentWithVideo(firstName: string, clip: Buffer, category = 'dancer') {
  const user = await createUser(ctx, 'renter');
  const t = (await post(ctx, '/api/talent/me', {
    legalName: `${firstName} Privatesurname`, firstName, category, city: 'Pune', headline: `${category} for shows and weddings`,
    bio: 'Performer.', styles: 'Bollywood', languages: 'Hindi', eventTypes: ['wedding'],
  }, user.auth)).body;
  await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth);
  await post(ctx, `/api/admin/talent/${t.id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${t.id}/kyc`, { decision: 'approve', reason: 'ID checked', idType: 'pan', idLast4: '1234' }, admin.auth);
  await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);

  const form = new FormData();
  form.append('video', new Blob([clip], { type: 'video/mp4' }), 'v.mp4');
  const up = await fetch(`${ctx.baseUrl}/api/talent/me/videos`, { method: 'POST', body: form, headers: user.auth });
  assert.equal(up.status, 200, await up.text());
  await videoQueueIdle();
  const mine = (await get(ctx, '/api/talent/me', user.auth)).body.profile.myPortfolio.find((m: { kind: string }) => m.kind === 'video');
  await post(ctx, `/api/admin/talent-media/${mine.id}/review`, { decision: 'approve', reason: 'Own performance' }, admin.auth);
  return { user, talent: t as { id: number; slug: string }, mediaId: mine.id as number };
}

describe('showcase feed', () => {
  test('shows short approved videos of public talent, public data only; long, hidden or paused ones are left out', async () => {
    const a = await talentWithVideo('Avni', clips.short);
    const b = await talentWithVideo('Bela', clips.long);
    const c = await talentWithVideo('Chhavi', clips.short, 'singer');

    const feed = await get(ctx, '/api/showcase');
    assert.equal(feed.status, 200);
    const ids = feed.body.items.map((i: { mediaId: number }) => i.mediaId);
    assert.ok(ids.includes(a.mediaId) && ids.includes(c.mediaId));
    assert.ok(!ids.includes(b.mediaId), 'videos over 60 seconds are not in the feed');
    const item = feed.body.items.find((i: { mediaId: number }) => i.mediaId === a.mediaId);
    assert.equal(item.talent.firstName, 'Avni');
    assert.equal(item.liked, false);
    assert.ok(!JSON.stringify(feed.body).includes('Privatesurname'));

    // The video itself streams from the public media route.
    assert.equal((await fetch(`${ctx.baseUrl}/api/talent/${a.talent.slug}/media/${a.mediaId}`, { headers: { range: 'bytes=0-9' } })).status, 206);

    const singers = await get(ctx, '/api/showcase?category=singer');
    assert.deepEqual(singers.body.items.map((i: { mediaId: number }) => i.mediaId), [c.mediaId]);

    // Admin keeps a video out of the feed; a paused talent disappears.
    await send(ctx, 'PUT', `/api/admin/talent-media/${c.mediaId}/showcase`, { show: false }, admin.auth);
    assert.ok(!(await get(ctx, '/api/showcase')).body.items.some((i: { mediaId: number }) => i.mediaId === c.mediaId));
    await send(ctx, 'PUT', `/api/admin/talent-media/${c.mediaId}/showcase`, { show: true }, admin.auth);
    await post(ctx, `/api/admin/talent/${c.talent.id}/suspend`, { reason: 'Paused for a month' }, admin.auth);
    assert.ok(!(await get(ctx, '/api/showcase')).body.items.some((i: { mediaId: number }) => i.mediaId === c.mediaId));
  });

  test('likes and saves need sign-in; counts and the Saved page follow', async () => {
    const d = await talentWithVideo('Diya', clips.short);
    assert.equal((await post(ctx, `/api/showcase/${d.mediaId}/like`, {})).status, 401);

    const fan1 = await createUser(ctx, 'renter');
    const fan2 = await createUser(ctx, 'renter');
    assert.deepEqual((await post(ctx, `/api/showcase/${d.mediaId}/like`, {}, fan1.auth)).body, { liked: true, likeCount: 1 });
    assert.deepEqual((await post(ctx, `/api/showcase/${d.mediaId}/like`, {}, fan1.auth)).body, { liked: true, likeCount: 1 }, 'liking twice counts once');
    assert.equal((await post(ctx, `/api/showcase/${d.mediaId}/like`, {}, fan2.auth)).body.likeCount, 2);
    assert.deepEqual((await send(ctx, 'DELETE', `/api/showcase/${d.mediaId}/like`, undefined, fan2.auth)).body, { liked: false, likeCount: 1 });

    const asFan = (await get(ctx, '/api/showcase', fan1.auth)).body.items.find((i: { mediaId: number }) => i.mediaId === d.mediaId);
    assert.equal(asFan.liked, true);
    assert.equal(asFan.likeCount, 1);

    assert.deepEqual((await post(ctx, `/api/showcase/${d.mediaId}/save`, {}, fan1.auth)).body, { saved: true });
    assert.deepEqual((await get(ctx, '/api/showcase/saved', fan1.auth)).body.items.map((i: { mediaId: number }) => i.mediaId), [d.mediaId]);
    assert.deepEqual((await get(ctx, '/api/showcase/saved', fan2.auth)).body.items, []);
    await send(ctx, 'DELETE', `/api/showcase/${d.mediaId}/save`, undefined, fan1.auth);
    assert.deepEqual((await get(ctx, '/api/showcase/saved', fan1.auth)).body.items, []);

    assert.equal((await post(ctx, '/api/showcase/999999/like', {}, fan1.auth)).status, 404);
  });

  test('deleting the video removes its likes; pages of 8', async () => {
    const e = await talentWithVideo('Eva', clips.short);
    const fan = await createUser(ctx, 'renter');
    await post(ctx, `/api/showcase/${e.mediaId}/like`, {}, fan.auth);
    await send(ctx, 'DELETE', `/api/talent/me/media/${e.mediaId}`, undefined, e.user.auth);
    const [[row]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM showcase_likes WHERE media_id = ?', [e.mediaId])) as any;
    assert.equal(Number(row.n), 0);

    const page1 = await get(ctx, '/api/showcase?page=1');
    assert.ok(page1.body.items.length <= 8);
    assert.equal(typeof page1.body.hasMore, 'boolean');
  });
});
