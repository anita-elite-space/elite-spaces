// Showcase feed (docs/product/elite-talent-business-rules.md section 20): short (<= 60 s), approved, watermarked
// portfolio videos of verified, public talent, with likes and saves for signed-in users. Keep SQL here.
// Privacy: only public talent data (PUBLIC_COLUMNS); likes and saves are removed with the user's account.
import type { RowDataPacket } from 'mysql2/promise';
import { SHOWCASE_MAX_SECONDS, SHOWCASE_PAGE_SIZE, type ShowcaseItem } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { PUBLIC_COLUMNS, PUBLIC_WHERE, toSummary } from '../talent/service';

/** A video is in the feed when it is short, approved, not hidden by an admin, and its talent is public. */
const IN_FEED = `m.kind = 'video' AND m.status = 'approved' AND m.showcase_hidden = 0
  AND m.duration_seconds IS NOT NULL AND m.duration_seconds <= ${SHOWCASE_MAX_SECONDS} AND ${PUBLIC_WHERE}`;

const ITEM_SELECT = (userId: number | null) => `
  SELECT ${PUBLIC_COLUMNS}, m.id AS media_id, m.duration_seconds, m.width, m.height, m.created_at AS media_created_at,
         (SELECT COUNT(*) FROM showcase_likes l WHERE l.media_id = m.id) AS like_count,
         ${userId ? 'EXISTS (SELECT 1 FROM showcase_likes l WHERE l.media_id = m.id AND l.user_id = ?)' : '0'} AS liked,
         ${userId ? 'EXISTS (SELECT 1 FROM showcase_saves s WHERE s.media_id = m.id AND s.user_id = ?)' : '0'} AS saved
    FROM talent_media m JOIN talent_profiles t ON t.id = m.talent_id`;

function toItem(r: RowDataPacket): ShowcaseItem {
  return {
    mediaId: Number(r.media_id),
    talent: toSummary(r),
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
    width: r.width === null ? null : Number(r.width),
    height: r.height === null ? null : Number(r.height),
    likeCount: Number(r.like_count),
    liked: Boolean(Number(r.liked)),
    saved: Boolean(Number(r.saved)),
    createdAt: (r.media_created_at as Date).toISOString(),
  };
}

/**
 * The feed: newest first, with liked videos lifted a little ("hot" score: likes against age in hours).
 * Pages of SHOWCASE_PAGE_SIZE; `hasMore` tells the page whether to offer "load more".
 */
export async function feed(userId: number | null, opts: { category?: string; page: number }): Promise<{ items: ShowcaseItem[]; hasMore: boolean }> {
  const params: unknown[] = userId ? [userId, userId] : [];
  let where = IN_FEED;
  if (opts.category) {
    where += ' AND t.category = ?';
    params.push(opts.category);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ITEM_SELECT(userId)} WHERE ${where}
      ORDER BY (like_count + 1) / POW(TIMESTAMPDIFF(HOUR, m.created_at, UTC_TIMESTAMP()) + 2, 1.2) DESC, m.id DESC
      LIMIT ? OFFSET ?`,
    [...params, SHOWCASE_PAGE_SIZE + 1, (opts.page - 1) * SHOWCASE_PAGE_SIZE],
  );
  return { items: rows.slice(0, SHOWCASE_PAGE_SIZE).map(toItem), hasMore: rows.length > SHOWCASE_PAGE_SIZE };
}

export async function saved(userId: number): Promise<ShowcaseItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ITEM_SELECT(userId)} JOIN showcase_saves sv ON sv.media_id = m.id AND sv.user_id = ?
      WHERE ${IN_FEED} ORDER BY sv.created_at DESC LIMIT 100`,
    [userId, userId, userId],
  );
  return rows.map(toItem);
}

async function assertInFeed(mediaId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT m.id FROM talent_media m JOIN talent_profiles t ON t.id = m.talent_id WHERE m.id = ? AND ${IN_FEED}`, [mediaId]);
  if (!rows[0]) throw new HttpError(404, 'Video not found', 'video_not_found');
}

async function likeCount(mediaId: number): Promise<number> {
  const [[row]] = await pool.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM showcase_likes WHERE media_id = ?', [mediaId]);
  return Number(row.n);
}

export async function setLike(userId: number, mediaId: number, on: boolean): Promise<{ liked: boolean; likeCount: number }> {
  await assertInFeed(mediaId);
  if (on) await pool.execute('INSERT IGNORE INTO showcase_likes (user_id, media_id) VALUES (?, ?)', [userId, mediaId]);
  else await pool.execute('DELETE FROM showcase_likes WHERE user_id = ? AND media_id = ?', [userId, mediaId]);
  return { liked: on, likeCount: await likeCount(mediaId) };
}

export async function setSave(userId: number, mediaId: number, on: boolean): Promise<{ saved: boolean }> {
  if (on) {
    await assertInFeed(mediaId);
    await pool.execute('INSERT IGNORE INTO showcase_saves (user_id, media_id) VALUES (?, ?)', [userId, mediaId]);
  } else {
    await pool.execute('DELETE FROM showcase_saves WHERE user_id = ? AND media_id = ?', [userId, mediaId]);
  }
  return { saved: on };
}

/** Admin keeps an approved video in or out of the feed. */
export async function setShowcaseVisibility(adminId: number, mediaId: number, show: boolean): Promise<void> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id, talent_id FROM talent_media WHERE id = ? AND kind = 'video' FOR UPDATE", [mediaId]);
    if (!rows[0]) throw new HttpError(404, 'Video not found', 'video_not_found');
    await conn.execute('UPDATE talent_media SET showcase_hidden = ? WHERE id = ?', [show ? 0 : 1, mediaId]);
    await audit(conn, adminId, show ? 'showcase_show' : 'showcase_hide', 'talent', Number(rows[0].talent_id), { mediaId });
  });
}
