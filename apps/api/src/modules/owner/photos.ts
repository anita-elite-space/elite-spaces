// Studio photo uploads (owners and admins). Photos are re-encoded (EXIF/GPS removed, auto-rotated,
// at most 2000 px), stored privately and served through the API. No watermark (user decision).
// Changes show on a live studio at once; admins can delete any photo. Every change goes to audit_log.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { MAX_SPACE_PHOTOS } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import type { AuthUser } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { cleanImage, detectType, isImage } from '../../utils/uploads';
import { scopedSpace, type SpaceScope } from './service';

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
  new HttpError(409, `A studio can have up to ${MAX_SPACE_PHOTOS} photos. Delete some first (it has ${count}).`, 'too_many_photos');

export async function addSpacePhotos(scope: SpaceScope, spaceId: number, filePaths: string[]): Promise<void> {
  if (filePaths.length === 0) throw new HttpError(400, 'Choose at least one photo.', 'files_missing');
  // Check access and the limit before doing any work.
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const { count } = await photoCount(conn, spaceId);
    if (count + filePaths.length > MAX_SPACE_PHOTOS) throw tooMany(count);
  });

  const stored: { key: string; size: number }[] = [];
  try {
    for (const filePath of filePaths) {
      if (!isImage(await detectType(filePath))) throw new HttpError(400, 'Photos must be JPG, PNG or WebP images.', 'bad_file_type');
      let clean: string;
      try {
        clean = await cleanImage(filePath, 2000);
      } catch {
        throw new HttpError(400, 'One of the photos could not be read. Please try another.', 'bad_image');
      }
      try {
        const key = `spaces/${spaceId}/${crypto.randomUUID()}.jpg`;
        await storage.putFile(key, clean, 'image/jpeg');
        stored.push({ key, size: (await fsp.stat(clean)).size });
      } finally {
        await fsp.rm(clean, { force: true });
      }
    }
    await withTransaction(async (conn) => {
      await scopedSpace(conn, scope, spaceId, true);
      const { count, nextOrder } = await photoCount(conn, spaceId);
      if (count + stored.length > MAX_SPACE_PHOTOS) throw tooMany(count);
      for (const [i, s] of stored.entries()) {
        const [res] = await conn.execute<ResultSetHeader>(
          "INSERT INTO space_photos (space_id, url, storage_key, size_bytes, uploaded_by, sort_order) VALUES (?, '', ?, ?, ?, ?)",
          [spaceId, s.key, s.size, scope.actorId, nextOrder + i],
        );
        await conn.execute('UPDATE space_photos SET url = ? WHERE id = ?', [photoUrl(res.insertId), res.insertId]);
      }
      await audit(conn, scope.actorId, 'space_photos_upload', 'space', spaceId, { count: stored.length });
    });
  } catch (err) {
    // Nothing was saved: remove the files we already stored.
    await Promise.all(stored.map((s) => storage.remove(s.key).catch(() => {})));
    throw err;
  }
}

export async function deleteSpacePhoto(scope: SpaceScope, spaceId: number, photoId: number): Promise<void> {
  const key = await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, storage_key FROM space_photos WHERE id = ? AND space_id = ? FOR UPDATE', [photoId, spaceId]);
    if (!rows[0]) throw new HttpError(404, 'Photo not found', 'photo_not_found');
    await conn.execute('DELETE FROM space_photos WHERE id = ?', [photoId]);
    await audit(conn, scope.actorId, 'space_photo_delete', 'space', spaceId, { photo_id: photoId });
    return rows[0].storage_key as string | null;
  });
  // The file goes after the database change is committed; a failure only leaves an orphan file.
  if (key) await storage.remove(key).catch((err) => console.error('[photos] could not remove file', key, err));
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

/** A photo file. Live studios: anyone. Drafts, in review or suspended: only the owner and admins. */
export async function photoFile(photoId: number, user: AuthUser | undefined): Promise<StoredFileInfo & { isPublic: boolean }> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.storage_key, p.size_bytes, s.status, s.owner_id FROM space_photos p JOIN spaces s ON s.id = p.space_id WHERE p.id = ?`,
    [photoId],
  );
  const r = rows[0];
  if (!r || !r.storage_key) throw new HttpError(404, 'Photo not found', 'photo_not_found');
  const isPublic = r.status === 'verified';
  const allowed = isPublic || (user && (user.role === 'admin' || Number(r.owner_id) === user.id));
  if (!allowed) throw new HttpError(404, 'Photo not found', 'photo_not_found');
  return { key: r.storage_key, mimeType: 'image/jpeg', sizeBytes: Number(r.size_bytes), isPublic };
}
