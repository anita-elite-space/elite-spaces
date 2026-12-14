// Studio photo uploads: cleaned (no EXIF/GPS), stored privately, limited to 10, owner-scoped,
// private until the studio is live, reorderable (first = cover), and files removed on delete.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createSpace, createUser, get, post, send, startTestApp, testJpeg, uploadSpacePhotos, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  await fs.rm(path.resolve('storage-test'), { recursive: true, force: true });
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

async function newOwner() {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name: 'Photo Owner' }, user.auth);
  return { id: user.id, auth: { authorization: `Bearer ${res.body.accessToken}` } };
}

/** GET a photo through the API and return status and bytes. */
async function fetchPhoto(url: string, headers: Record<string, string> = {}, size?: 'thumb') {
  const id = url.split('?')[0].split('/').pop();
  const res = await fetch(`${ctx.baseUrl}/api/spaces/photos/${id}${size ? `?size=${size}` : ''}`, { headers });
  return { status: res.status, cache: res.headers.get('cache-control'), body: Buffer.from(await res.arrayBuffer()) };
}

describe('studio photo uploads', () => {
  test('an owner uploads photos: location data is removed and draft photos are private', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id, { status: 'draft' });
    const res = await uploadSpacePhotos(ctx, `/api/owner/spaces/${space.id}/photos`, owner.auth, [await testJpeg({ gps: true }), await testJpeg()]);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const uploaded = res.body.photos.slice(-2);
    assert.ok(uploaded.every((p: { url: string }) => /^\/spaces\/photos\/\d+$/.test(p.url)));

    const mine = await fetchPhoto(uploaded[0].url, owner.auth);
    assert.equal(mine.status, 200);
    assert.equal(mine.cache, 'private, no-store');
    const meta = await sharp(mine.body).metadata();
    assert.equal(meta.format, 'webp', 'stored as WebP (smaller)');
    assert.equal(meta.exif, undefined, 'EXIF (with GPS) removed');

    // The card-size copy: WebP, at most 480 px, smaller than the full photo, no EXIF, same privacy.
    const thumb = await fetchPhoto(uploaded[0].url, owner.auth, 'thumb');
    assert.equal(thumb.status, 200);
    const tmeta = await sharp(thumb.body).metadata();
    assert.equal(tmeta.format, 'webp');
    assert.ok(Math.max(tmeta.width ?? 0, tmeta.height ?? 0) <= 480, 'thumbnail is at most 480 px');
    assert.ok(thumb.body.length < mine.body.length, 'thumbnail is smaller than the full photo');
    assert.equal(tmeta.exif, undefined);
    assert.equal((await fetchPhoto(uploaded[0].url, {}, 'thumb')).status, 404, 'thumbnail of a draft is private too');

    assert.equal((await fetchPhoto(uploaded[0].url)).status, 404, 'not public while the studio is a draft');
    const stranger = await createUser(ctx);
    assert.equal((await fetchPhoto(uploaded[0].url, stranger.auth)).status, 404);
    assert.equal((await fetchPhoto(uploaded[0].url, admin.auth)).status, 200, 'admins can see it');

    await ctx.db.execute("UPDATE spaces SET status = 'verified' WHERE id = ?", [space.id]);
    const live = await fetchPhoto(uploaded[0].url);
    assert.equal(live.status, 200, 'public once the studio is live');
    assert.match(String(live.cache), /^public/);
    assert.equal((await fetchPhoto(uploaded[0].url, {}, 'thumb')).status, 200, 'thumbnail public once live');
    const card = (await get(ctx, `/api/owner/spaces/${space.id}`, owner.auth)).body.photoUrl;
    assert.match(card, /\?size=thumb$/, 'cards use the small copy');
    const [log] = (await ctx.db.query("SELECT 1 FROM audit_log WHERE action = 'space_photos_upload' AND entity_id = ?", [space.id])) as any;
    assert.equal(log.length, 1);
  });

  test('older JPEG photos get their thumbnail made the first time it is asked for', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const key = `spaces/${space.id}/old-photo.jpg`;
    const file = path.resolve('storage-test', key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#887766' } }).jpeg().toBuffer());
    const [res] = (await ctx.db.execute(
      "INSERT INTO space_photos (space_id, url, storage_key, size_bytes, sort_order) VALUES (?, '', ?, 1000, 0)", [space.id, key],
    )) as any;
    const id = Number(res.insertId);
    await ctx.db.execute('UPDATE space_photos SET url = ? WHERE id = ?', [`/spaces/photos/${id}`, id]);

    const full = await fetchPhoto(`/spaces/photos/${id}`);
    assert.equal((await sharp(full.body).metadata()).format, 'jpeg', 'older photos still work as JPEG');
    const thumb = await fetchPhoto(`/spaces/photos/${id}`, {}, 'thumb');
    assert.equal(thumb.status, 200);
    const meta = await sharp(thumb.body).metadata();
    assert.deepEqual([meta.format, meta.width], ['webp', 480]);
    const [[row]] = (await ctx.db.query('SELECT thumb_key, thumb_size_bytes FROM space_photos WHERE id = ?', [id])) as any;
    assert.ok(row.thumb_key, 'stored for next time');
    assert.equal(Number(row.thumb_size_bytes), thumb.body.length);
    await fs.access(path.resolve('storage-test', row.thumb_key));
  });

  test('refuses fake images, too many photos and other owners', async () => {
    const owner = await newOwner();
    const other = await newOwner();
    const space = await createSpace(ctx, owner.id, { status: 'draft' });
    const url = `/api/owner/spaces/${space.id}/photos`;

    const fake = await uploadSpacePhotos(ctx, url, owner.auth, [Buffer.from('this is not a picture')]);
    assert.equal(fake.body.error, 'bad_file_type');
    assert.equal((await uploadSpacePhotos(ctx, url, owner.auth, [])).body.error, 'files_missing');
    assert.equal((await uploadSpacePhotos(ctx, url, other.auth, [await testJpeg()])).status, 404, "another owner's studio");
    const renter = await createUser(ctx);
    assert.equal((await uploadSpacePhotos(ctx, url, renter.auth, [await testJpeg()])).status, 403);

    const [[{ n: before }]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM space_photos WHERE space_id = ?', [space.id])) as any;
    const room = 10 - Number(before);
    const ok = await uploadSpacePhotos(ctx, url, owner.auth, await Promise.all(Array.from({ length: room }, () => testJpeg())));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const eleventh = await uploadSpacePhotos(ctx, url, owner.auth, [await testJpeg()]);
    assert.equal(eleventh.body.error, 'too_many_photos');
  });

  test('reorder sets the cover; delete removes the photo and its file', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id, { status: 'draft' });
    await ctx.db.execute('DELETE FROM space_photos WHERE space_id = ?', [space.id]);
    const up = await uploadSpacePhotos(ctx, `/api/owner/spaces/${space.id}/photos`, owner.auth, [await testJpeg({ color: '#ff0000' }), await testJpeg({ color: '#00ff00' })]);
    const [a, b] = up.body.photos as { id: number; url: string }[];

    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${space.id}/photos/order`, { ids: [b.id] }, owner.auth)).body.error, 'photo_list_changed');
    const reordered = await send(ctx, 'PUT', `/api/owner/spaces/${space.id}/photos/order`, { ids: [b.id, a.id] }, owner.auth);
    assert.equal(reordered.status, 200);
    assert.deepEqual(reordered.body.photos.map((p: { id: number }) => p.id), [b.id, a.id]);
    assert.equal(reordered.body.photoUrl, `${b.url}?size=thumb`, 'the first photo is the cover (small copy on cards)');

    const [[row]] = (await ctx.db.query('SELECT storage_key, thumb_key FROM space_photos WHERE id = ?', [a.id])) as any;
    const file = path.resolve('storage-test', row.storage_key);
    const thumbFile = path.resolve('storage-test', row.thumb_key);
    await fs.access(file);
    await fs.access(thumbFile);
    const other = await newOwner();
    assert.equal((await send(ctx, 'DELETE', `/api/owner/spaces/${space.id}/photos/${a.id}`, undefined, other.auth)).status, 404);
    const del = await send(ctx, 'DELETE', `/api/owner/spaces/${space.id}/photos/${a.id}`, undefined, owner.auth);
    assert.equal(del.status, 200);
    assert.deepEqual(del.body.photos.map((p: { id: number }) => p.id), [b.id]);
    await assert.rejects(fs.access(file), 'the file is deleted too');
    await assert.rejects(fs.access(thumbFile), 'and its thumbnail');
  });

  test('admins can upload to and delete photos of any studio', async () => {
    const owner = await newOwner();
    const space = await createSpace(ctx, owner.id);
    const up = await uploadSpacePhotos(ctx, `/api/admin/spaces/${space.id}/photos`, admin.auth, [await testJpeg()]);
    assert.equal(up.status, 201, JSON.stringify(up.body));
    const added = up.body.photos.at(-1);
    const del = await send(ctx, 'DELETE', `/api/admin/spaces/${space.id}/photos/${added.id}`, undefined, admin.auth);
    assert.equal(del.status, 200);
    const noPerm = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await uploadSpacePhotos(ctx, `/api/admin/spaces/${space.id}/photos`, noPerm.auth, [await testJpeg()])).status, 403);
    assert.equal((await get(ctx, '/api/spaces/photos/999999999')).status, 404);
  });
});
