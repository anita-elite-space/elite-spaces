// Phase 3a: watermarked portfolio (rules sections 3 and 4): up to 10 photos and 3 videos per talent.
// - Photos are watermarked immediately; videos are watermarked in the background (status "processing").
// - Every item needs admin approval before customers see it (a video could itself show a handle or number).
// - Only the watermarked version is kept; the original video is deleted once processed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MAX_PORTFOLIO_PHOTOS,
  MAX_PORTFOLIO_VIDEO_SECONDS,
  MAX_PORTFOLIO_VIDEOS,
  type PortfolioItem,
  type TalentMediaItem,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { detectType, EXTENSION, isImage, isVideo, videoDurationSeconds } from '../../utils/uploads';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { watermarkPhoto, watermarkVideo } from '../../utils/watermark';

const TMP_DIR = path.join(os.tmpdir(), 'elite-uploads');
const ACTIVE = "('processing', 'pending', 'approved')";

/** Who is uploading: the talent themselves (needs review) or an admin (approved straight away). */
export type Uploader = { kind: 'talent'; userId: number } | { kind: 'admin'; adminId: number };
const actorId = (u: Uploader) => (u.kind === 'talent' ? u.userId : u.adminId);

const MEDIA_COLUMNS = 'id, kind, mime_type, size_bytes, duration_seconds, status, review_note, showcase_hidden, created_at';

export function toMediaItem(r: RowDataPacket): TalentMediaItem {
  return {
    id: Number(r.id),
    kind: r.kind,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
    status: r.status,
    reviewNote: r.review_note ?? null,
    showcaseHidden: Boolean(r.showcase_hidden),
    createdAt: (r.created_at as Date).toISOString(),
  };
}

/** All portfolio items of a talent in any status (talent's own page and admin review). */
export async function portfolioOf(talentId: number): Promise<TalentMediaItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${MEDIA_COLUMNS} FROM talent_media WHERE talent_id = ? AND kind IN ('photo', 'video') AND status <> 'replaced'
      ORDER BY kind = 'video', sort_order, id`,
    [talentId],
  );
  return rows.map(toMediaItem);
}

/** Approved items for the public profile. */
export async function publicPortfolio(talentId: number): Promise<PortfolioItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, kind, width, height, duration_seconds FROM talent_media
      WHERE talent_id = ? AND kind IN ('photo', 'video') AND status = 'approved' ORDER BY kind = 'video', sort_order, id`,
    [talentId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    kind: r.kind,
    width: r.width === null ? null : Number(r.width),
    height: r.height === null ? null : Number(r.height),
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
  }));
}

async function lockTalentForUpload(conn: PoolConnection, talentId: number) {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM talent_profiles WHERE id = ? FOR UPDATE', [talentId]);
  if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  if (rows[0].status === 'blocked') throw new HttpError(409, 'This profile is blocked.', 'talent_blocked');
}

async function activeCount(conn: PoolConnection, talentId: number, kind: 'photo' | 'video'): Promise<{ count: number; nextOrder: number }> {
  const [[row]] = await conn.query<RowDataPacket[]>(
    `SELECT SUM(status IN ${ACTIVE}) AS n, COALESCE(MAX(sort_order), 0) + 1 AS next_order
       FROM talent_media WHERE talent_id = ? AND kind = ?`,
    [talentId, kind],
  );
  return { count: Number(row.n ?? 0), nextOrder: Number(row.next_order) };
}

export async function talentIdOfUser(userId: number): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id FROM talent_profiles WHERE user_id = ?', [userId]);
  if (!rows[0]) throw new HttpError(404, 'Create your talent profile first', 'no_talent_profile');
  return Number(rows[0].id);
}

// ---------------------------------------------------------------- photos

export async function addPhotos(uploader: Uploader, talentId: number, filePaths: string[]): Promise<TalentMediaItem[]> {
  if (filePaths.length === 0) throw new HttpError(400, 'Choose at least one photo.', 'files_missing');
  // Check the limit before doing any work.
  await withTransaction(async (conn) => {
    await lockTalentForUpload(conn, talentId);
    const { count } = await activeCount(conn, talentId, 'photo');
    if (count + filePaths.length > MAX_PORTFOLIO_PHOTOS) {
      throw new HttpError(409, `You can have up to ${MAX_PORTFOLIO_PHOTOS} photos. Delete some first (you have ${count}).`, 'too_many_photos');
    }
  });

  const stored: { key: string; size: number; width: number; height: number }[] = [];
  try {
    for (const filePath of filePaths) {
      if (!isImage(await detectType(filePath))) throw new HttpError(400, 'Photos must be JPG, PNG or WebP images.', 'bad_file_type');
      let marked;
      try {
        marked = await watermarkPhoto(filePath);
      } catch {
        throw new HttpError(400, 'One of the photos could not be read. Please try another.', 'bad_image');
      }
      try {
        const key = `talent/${talentId}/photo/${crypto.randomUUID()}.jpg`;
        await storage.putFile(key, marked.path, 'image/jpeg');
        stored.push({ key, size: (await fsp.stat(marked.path)).size, width: marked.width, height: marked.height });
      } finally {
        await fsp.rm(marked.path, { force: true });
      }
    }
    await withTransaction(async (conn) => {
      await lockTalentForUpload(conn, talentId);
      const { count, nextOrder } = await activeCount(conn, talentId, 'photo');
      if (count + stored.length > MAX_PORTFOLIO_PHOTOS) throw new HttpError(409, `You can have up to ${MAX_PORTFOLIO_PHOTOS} photos.`, 'too_many_photos');
      const approved = uploader.kind === 'admin';
      await conn.query(
        `INSERT INTO talent_media (talent_id, kind, storage_key, mime_type, size_bytes, width, height, sort_order, status,
                                   uploaded_by, reviewed_by, reviewed_at, review_note) VALUES ?`,
        [
          stored.map((s, i) => [
            talentId, 'photo', s.key, 'image/jpeg', s.size, s.width, s.height, nextOrder + i,
            approved ? 'approved' : 'pending', actorId(uploader), approved ? uploader.adminId : null,
            approved ? new Date() : null, approved ? 'Uploaded by admin' : null,
          ]),
        ],
      );
      await audit(conn, actorId(uploader), 'talent_photos_upload', 'talent', talentId, { count: stored.length, by: uploader.kind });
    });
  } catch (err) {
    await Promise.all(stored.map((s) => storage.remove(s.key).catch(() => {})));
    throw err;
  }
  return portfolioOf(talentId);
}

// ---------------------------------------------------------------- videos (processed in the background)

export async function addVideo(uploader: Uploader, talentId: number, filePath?: string): Promise<TalentMediaItem[]> {
  if (!filePath) throw new HttpError(400, 'Choose a video.', 'files_missing');
  const type = await detectType(filePath);
  if (!type || !isVideo(type)) throw new HttpError(400, 'Videos must be MP4, MOV or WebM files.', 'bad_file_type');
  const seconds = await videoDurationSeconds(filePath);
  if (seconds === null) throw new HttpError(400, 'This video could not be read.', 'bad_video');
  if (seconds > MAX_PORTFOLIO_VIDEO_SECONDS) {
    throw new HttpError(400, `Videos can be up to ${MAX_PORTFOLIO_VIDEO_SECONDS / 60} minutes long (this one is ${seconds} seconds).`, 'video_too_long');
  }

  const id = crypto.randomUUID();
  const sourceKey = `talent/${talentId}/video-src/${id}.${EXTENSION[type]}`;
  const finalKey = `talent/${talentId}/video/${id}.mp4`;
  await storage.putFile(sourceKey, filePath, type);
  let mediaId: number;
  try {
    mediaId = await withTransaction(async (conn) => {
      await lockTalentForUpload(conn, talentId);
      const { count, nextOrder } = await activeCount(conn, talentId, 'video');
      if (count >= MAX_PORTFOLIO_VIDEOS) {
        throw new HttpError(409, `You can have up to ${MAX_PORTFOLIO_VIDEOS} videos. Delete one first.`, 'too_many_videos');
      }
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO talent_media (talent_id, kind, storage_key, source_key, mime_type, size_bytes, duration_seconds, sort_order,
                                   status, uploaded_by, reviewed_by)
         VALUES (?, 'video', ?, ?, 'video/mp4', 0, ?, ?, 'processing', ?, ?)`,
        [talentId, finalKey, sourceKey, seconds, nextOrder, actorId(uploader), uploader.kind === 'admin' ? uploader.adminId : null],
      );
      await audit(conn, actorId(uploader), 'talent_video_upload', 'talent', talentId, { seconds, by: uploader.kind });
      return res.insertId;
    });
  } catch (err) {
    await storage.remove(sourceKey).catch(() => {});
    throw err;
  }
  enqueueVideo(mediaId);
  return portfolioOf(talentId);
}

const queue: number[] = [];
let working = false;
let idleWaiters: (() => void)[] = [];

function enqueueVideo(mediaId: number) {
  if (!queue.includes(mediaId)) queue.push(mediaId);
  void drain();
}

async function drain() {
  if (working) return;
  working = true;
  try {
    while (queue.length) {
      const id = queue.shift()!;
      await processVideo(id).catch((err) => console.error(`[video] ${id} failed:`, err instanceof Error ? err.message : err));
    }
  } finally {
    working = false;
    const waiters = idleWaiters;
    idleWaiters = [];
    waiters.forEach((w) => w());
  }
}

/** Resolves when no video is waiting or being processed (used by tests). */
export function videoQueueIdle(): Promise<void> {
  if (!working && queue.length === 0) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

async function processVideo(mediaId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, storage_key, source_key, reviewed_by FROM talent_media WHERE id = ? AND status = 'processing'",
    [mediaId],
  );
  const m = rows[0];
  if (!m || !m.source_key) return;
  const local = path.join(TMP_DIR, `${crypto.randomUUID()}-src`);
  let marked: { path: string; width: number; height: number } | null = null;
  try {
    await pipeline(await storage.read(m.source_key), fs.createWriteStream(local));
    marked = await watermarkVideo(local, MAX_PORTFOLIO_VIDEO_SECONDS);
    await storage.putFile(m.storage_key, marked.path, 'video/mp4');
    const { size } = await fsp.stat(marked.path);
    await pool.execute(
      `UPDATE talent_media SET status = ?, size_bytes = ?, width = ?, height = ?, source_key = NULL,
              reviewed_at = IF(reviewed_by IS NULL, NULL, UTC_TIMESTAMP()), review_note = IF(reviewed_by IS NULL, NULL, 'Uploaded by admin')
        WHERE id = ?`,
      [m.reviewed_by ? 'approved' : 'pending', size, marked.width, marked.height, mediaId],
    );
    await storage.remove(m.source_key).catch(() => {});
  } catch (err) {
    await pool.execute(
      "UPDATE talent_media SET status = 'failed', source_key = NULL, review_note = 'This video could not be processed. Please try another file.' WHERE id = ?",
      [mediaId],
    );
    await storage.remove(m.source_key).catch(() => {});
    throw err;
  } finally {
    await fsp.rm(local, { force: true });
    if (marked) await fsp.rm(marked.path, { force: true });
  }
}

/** On API start: finish videos that were still processing when the server stopped. */
export async function resumeVideoProcessing(): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM talent_media WHERE kind = 'video' AND status = 'processing' ORDER BY id");
  rows.forEach((r) => enqueueVideo(Number(r.id)));
}

// ---------------------------------------------------------------- review, delete, files

async function removeItem(conn: PoolConnection, m: RowDataPacket, actor: number, action: string) {
  await conn.execute('DELETE FROM talent_media WHERE id = ?', [m.id]);
  await audit(conn, actor, action, 'talent', Number(m.talent_id), { mediaId: Number(m.id), kind: m.kind });
}

/** The talent deletes one of their own portfolio items (any status). */
export async function deleteOwn(userId: number, mediaId: number): Promise<TalentMediaItem[]> {
  const talentId = await talentIdOfUser(userId);
  const keys = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id, talent_id, kind, status, storage_key, source_key FROM talent_media WHERE id = ? AND talent_id = ? AND kind IN ('photo', 'video') FOR UPDATE",
      [mediaId, talentId],
    );
    const m = rows[0];
    if (!m) throw new HttpError(404, 'File not found', 'file_not_found');
    if (m.status === 'processing') throw new HttpError(409, 'This video is still being processed. Try again in a minute.', 'still_processing');
    await removeItem(conn, m, userId, 'talent_media_delete');
    return [m.storage_key, m.source_key].filter(Boolean) as string[];
  });
  await Promise.all(keys.map((k) => storage.remove(k).catch(() => {})));
  return portfolioOf(talentId);
}

export async function adminDelete(adminId: number, mediaId: number): Promise<void> {
  const keys = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id, talent_id, kind, status, storage_key, source_key FROM talent_media WHERE id = ? AND kind IN ('photo', 'video') FOR UPDATE",
      [mediaId],
    );
    const m = rows[0];
    if (!m) throw new HttpError(404, 'File not found', 'file_not_found');
    if (m.status === 'processing') throw new HttpError(409, 'This video is still being processed.', 'still_processing');
    await removeItem(conn, m, adminId, 'talent_media_admin_delete');
    return [m.storage_key, m.source_key].filter(Boolean) as string[];
  });
  await Promise.all(keys.map((k) => storage.remove(k).catch(() => {})));
}

/** Admin approves or rejects a portfolio item, with a reason the talent sees. */
export async function reviewItem(adminId: number, mediaId: number, decision: 'approve' | 'reject', reason: string): Promise<TalentMediaItem> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id, talent_id, kind, status FROM talent_media WHERE id = ? AND kind IN ('photo', 'video') FOR UPDATE",
      [mediaId],
    );
    const m = rows[0];
    if (!m) throw new HttpError(404, 'File not found', 'file_not_found');
    if (m.status === 'processing' || m.status === 'failed') throw new HttpError(409, 'This item cannot be reviewed yet.', 'not_reviewable');
    await conn.execute('UPDATE talent_media SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?', [
      decision === 'approve' ? 'approved' : 'rejected',
      reason,
      adminId,
      mediaId,
    ]);
    await audit(conn, adminId, `talent_media_${decision}`, 'talent', Number(m.talent_id), { mediaId, kind: m.kind, reason });
  });
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${MEDIA_COLUMNS} FROM talent_media WHERE id = ?`, [mediaId]);
  return toMediaItem(rows[0]);
}

/** A talent's own photo/video file (any status), for their preview. */
export async function ownFile(userId: number, mediaId: number): Promise<StoredFileInfo> {
  const talentId = await talentIdOfUser(userId);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT storage_key, mime_type, size_bytes FROM talent_media WHERE id = ? AND talent_id = ? AND kind IN ('photo', 'video') AND status NOT IN ('processing', 'failed')",
    [mediaId, talentId],
  );
  if (!rows[0]) throw new HttpError(404, 'File not found', 'file_not_found');
  return { key: rows[0].storage_key, mimeType: rows[0].mime_type, sizeBytes: Number(rows[0].size_bytes) };
}

/** A public, approved, watermarked file of a talent who is visible to customers. */
export async function publicFile(slug: string, mediaId: number, publicWhere: string): Promise<StoredFileInfo> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT m.storage_key, m.mime_type, m.size_bytes
       FROM talent_media m JOIN talent_profiles t ON t.id = m.talent_id
      WHERE m.id = ? AND t.slug = ? AND m.kind IN ('photo', 'video') AND m.status = 'approved' AND ${publicWhere}`,
    [mediaId, slug],
  );
  if (!rows[0]) throw new HttpError(404, 'File not found', 'file_not_found');
  return { key: rows[0].storage_key, mimeType: rows[0].mime_type, sizeBytes: Number(rows[0].size_bytes) };
}
