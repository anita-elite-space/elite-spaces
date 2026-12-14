// Studio photo uploads (owners and admins). Photos are re-encoded as WebP (EXIF/GPS removed, auto-rotated,
// at most 1280 px) plus a 480 px thumbnail for cards, stored privately and served through the API. No watermark (user decision).
// Changes show on a live studio at once; admins can delete any photo. Every change goes to audit_log.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import fs from 'node:fs';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { MAX_SPACE_PHOTOS } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import type { AuthUser } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { detectType, isImage, webpImage } from '../../utils/uploads';
import { scopedSpace, type SpaceScope } from './service';

/** Full photo: longest side and WebP quality. Thumbnail for cards and lists: smaller and lighter. */
const FULL = { side: 1280, quality: 75 };
const THUMB = { side: 480, quality: 70 };

/** Web path that serves an uploaded photo (the website proxies it to the API). */
export const photoUrl = (photoId: number) => `/spaces/photos/${photoId}`;

async function photoCount(conn: PoolConnection, spaceId: number): Promise<{ count: number; nextOrder: number }> {
  const [[row]] = await conn.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM space_photos WHERE space_id = ?',
    [spaceId],
  );
  return { count: Number(row.n), nextOrder: Number(row.next_order) };
}

const tooMany = (count: number) =>
  new HttpError(409, `A space can have up to ${MAX_SPACE_PHOTOS} photos. Delete some first (it has ${count}).`, 'too_many_photos');

export async function addSpacePhotos(scope: SpaceScope, spaceId: number, filePaths: string[]): Promise<void> {
  if (filePaths.length === 0) throw new HttpError(400, 'Choose at least one photo.', 'files_missing');
  // Check access and the limit before doing any work.
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const { count } = await photoCount(conn, spaceId);
    if (count + filePaths.length > MAX_SPACE_PHOTOS) throw tooMany(count);
  });

  const stored: { key: string; thumbKey: string; size: number; thumbSize: number }[] = [];
  try {
    for (const filePath of filePaths) {
      if (!isImage(await detectType(filePath))) throw new HttpError(400, 'Photos must be JPG, PNG or WebP images.', 'bad_file_type');
      let full: string | undefined;
      let thumb: string | undefined;
      try {
        full = await webpImage(filePath, FULL.side, FULL.quality);
        thumb = await webpImage(filePath, THUMB.side, THUMB.quality);
      } catch {
        if (full) await fsp.rm(full, { force: true });
        throw new HttpError(400, 'One of the photos could not be read. Please try another.', 'bad_image');
      }
      try {
        const id = crypto.randomUUID();
        const entry = {
          key: `spaces/${spaceId}/${id}.webp`, thumbKey: `spaces/${spaceId}/${id}-thumb.webp`,
          size: (await fsp.stat(full)).size, thumbSize: (await fsp.stat(thumb)).size,
        };
        await storage.putFile(entry.key, full, 'image/webp');
        stored.push(entry);
        await storage.putFile(entry.thumbKey, thumb, 'image/webp');
      } finally {
        await fsp.rm(full, { force: true });
        await fsp.rm(thumb, { force: true });
      }
    }
    await withTransaction(async (conn) => {
      await scopedSpace(conn, scope, spaceId, true);
      const { count, nextOrder } = await photoCount(conn, spaceId);
      if (count + stored.length > MAX_SPACE_PHOTOS) throw tooMany(count);
      for (const [i, s] of stored.entries()) {
        const [res] = await conn.execute<ResultSetHeader>(
          "INSERT INTO space_photos (space_id, url, storage_key, thumb_key, thumb_size_bytes, mime_type, size_bytes, uploaded_by, sort_order) VALUES (?, '', ?, ?, ?, 'image/webp', ?, ?, ?)",
          [spaceId, s.key, s.thumbKey, s.thumbSize, s.size, scope.actorId, nextOrder + i],
        );
        await conn.execute('UPDATE space_photos SET url = ? WHERE id = ?', [photoUrl(res.insertId), res.insertId]);
      }
      await audit(conn, scope.actorId, 'space_photos_upload', 'space', spaceId, { count: stored.length });
    });
  } catch (err) {
    // Nothing was saved: remove the files we already stored.
    await Promise.all(stored.flatMap((s) => [s.key, s.thumbKey]).map((k) => storage.remove(k).catch(() => {})));
    throw err;
  }
}

export async function deleteSpacePhoto(scope: SpaceScope, spaceId: number, photoId: number): Promise<void> {
  const key = await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, storage_key, thumb_key FROM space_photos WHERE id = ? AND space_id = ? FOR UPDATE', [photoId, spaceId]);
    if (!rows[0]) throw new HttpError(404, 'Photo not found', 'photo_not_found');
    await conn.execute('DELETE FROM space_photos WHERE id = ?', [photoId]);
    await audit(conn, scope.actorId, 'space_photo_delete', 'space', spaceId, { photo_id: photoId });
    return [rows[0].storage_key, rows[0].thumb_key].filter(Boolean) as string[];
  });
  // The files go after the database change is committed; a failure only leaves an orphan file.
  for (const k of key) await storage.remove(k).catch((err) => console.error('[photos] could not remove file', k, err));
}

/** New order: every photo id of the studio, first = cover. */
export async function reorderSpacePhotos(scope: SpaceScope, spaceId: number, ids: number[]): Promise<void> {
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM space_photos WHERE space_id = ? FOR UPDATE', [spaceId]);
    const current = new Set(rows.map((r) => Number(r.id)));
    if (ids.length !== current.size || new Set(ids).size !== ids.length || !ids.every((id) => current.has(id))) {
      throw new HttpError(400, 'The photo list has changed. Please reload the page.', 'photo_list_changed');
    }
    for (const [i, id] of ids.entries()) await conn.execute('UPDATE space_photos SET sort_order = ? WHERE id = ?', [i, id]);
    await audit(conn, scope.actorId, 'space_photos_reorder', 'space', spaceId, { cover: ids[0] });
  });
}

/**
 * A photo file (size 'thumb' = the 480 px card copy). Live studios: anyone. Drafts, in review or suspended: only the
 * owner and admins. Older photos without a thumbnail get one made and stored the first time it is asked for.
 */
export async function photoFile(photoId: number, user: AuthUser | undefined, size: 'full' | 'thumb' = 'full'): Promise<StoredFileInfo & { isPublic: boolean }> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.storage_key, p.thumb_key, p.thumb_size_bytes, p.mime_type, p.size_bytes, s.status, s.owner_id FROM space_photos p JOIN spaces s ON s.id = p.space_id WHERE p.id = ?`,
    [photoId],
  );
  const r = rows[0];
  if (!r || !r.storage_key) throw new HttpError(404, 'Photo not found', 'photo_not_found');
  const isPublic = r.status === 'verified';
  const allowed = isPublic || (user && (user.role === 'admin' || Number(r.owner_id) === user.id));
  if (!allowed) throw new HttpError(404, 'Photo not found', 'photo_not_found');
  if (size === 'thumb') {
    const thumb = r.thumb_key ? { key: String(r.thumb_key), size: Number(r.thumb_size_bytes) } : await makeThumb(photoId, String(r.storage_key));
    if (thumb) return { key: thumb.key, mimeType: 'image/webp', sizeBytes: thumb.size, isPublic };
  }
  return { key: r.storage_key, mimeType: r.mime_type ?? 'image/jpeg', sizeBytes: Number(r.size_bytes), isPublic };
}

/** Makes and stores the thumbnail of an older photo. Returns its key, or null (then the full photo is served). */
async function makeThumb(photoId: number, sourceKey: string): Promise<{ key: string; size: number } | null> {
  const src = path.join(os.tmpdir(), `elite-thumb-src-${crypto.randomUUID()}`);
  let out: string | undefined;
  try {
    await pipeline(await storage.read(sourceKey), fs.createWriteStream(src));
    out = await webpImage(src, THUMB.side, THUMB.quality);
    const key = sourceKey.replace(/\.[a-z]+$/, '') + '-thumb.webp';
    await storage.putFile(key, out, 'image/webp');
    const size = (await fsp.stat(out)).size;
    // If another request made it at the same moment, both wrote the same picture under the same key.
    await pool.execute('UPDATE space_photos SET thumb_key = ?, thumb_size_bytes = ? WHERE id = ?', [key, size, photoId]);
    return { key, size };
  } catch (err) {
    console.error('[photos] could not make a thumbnail', photoId, (err as Error).message);
    return null;
  } finally {
    await fsp.rm(src, { force: true });
    if (out) await fsp.rm(out, { force: true });
  }
}
