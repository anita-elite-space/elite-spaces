// Reviews after completed bookings: 1-5 stars and an optional comment, one per booking, within
// REVIEW_WINDOW_DAYS of the end. Public reviews show the first name only. Comments with contact details
// are refused (contact filter). Admins can hide a review (audited); hidden reviews leave the average.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { REVIEW_WINDOW_DAYS, type AdminReview, type OwnerReview, type Review } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findContactInfo } from '../../utils/contactFilter';
import { notify } from '../notifications/service';
import type { ReviewBody } from './schema';

const firstName = (name: unknown, deleted: unknown) =>
  deleted ? null : String(name ?? '').trim().split(/\s+/)[0] || null;

function toReview(r: RowDataPacket): Review {
  return {
    id: Number(r.id),
    firstName: firstName(r.renter_name, r.renter_deleted),
    rating: Number(r.rating),
    comment: r.comment ?? null,
    createdAt: (r.created_at as Date).toISOString(),
  };
}

/** Keeps spaces.rating_avg / rating_count in step with the visible reviews. */
async function refreshRating(conn: PoolConnection, spaceId: number): Promise<void> {
  await conn.execute(
    `UPDATE spaces s SET
       rating_avg = (SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.space_id = s.id AND r.hidden_at IS NULL),
       rating_count = (SELECT COUNT(*) FROM reviews r WHERE r.space_id = s.id AND r.hidden_at IS NULL)
     WHERE s.id = ?`,
    [spaceId],
  );
}

export async function createReview(userId: number, body: ReviewBody): Promise<Review> {
  if (body.comment && findContactInfo(body.comment)) {
    throw new HttpError(400, 'Please remove phone numbers, emails, links or social handles from your review.', 'contact_info');
  }
  const id = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT id, renter_id, space_id, status, ends_at FROM bookings WHERE public_id = ? FOR UPDATE',
      [body.bookingId],
    );
    const b = rows[0];
    if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (b.status !== 'completed') throw new HttpError(409, 'You can review a booking after it has taken place.', 'not_completed');
    if ((b.ends_at as Date).getTime() < Date.now() - REVIEW_WINDOW_DAYS * 86_400_000) {
      throw new HttpError(409, `Reviews can be written within ${REVIEW_WINDOW_DAYS} days of the booking.`, 'review_window_passed');
    }
    let res: ResultSetHeader;
    try {
      [res] = await conn.execute<ResultSetHeader>(
        'INSERT INTO reviews (booking_id, space_id, renter_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
        [b.id, b.space_id, userId, body.rating, body.comment],
      );
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw new HttpError(409, 'You have already reviewed this booking.', 'already_reviewed');
      throw err;
    }
    await refreshRating(conn, Number(b.space_id));
    const [[s]] = await conn.query<RowDataPacket[]>('SELECT owner_id, name FROM spaces WHERE id = ?', [b.space_id]);
    await notify(conn, Number(s.owner_id), {
      kind: 'review_new',
      title: `New ${body.rating}-star review`,
      body: `A customer reviewed "${s.name}".`,
      link: '/owner/reviews',
    });
    return res.insertId;
  });
  const [rows] = await pool.query<RowDataPacket[]>(`${REVIEW_SELECT} WHERE r.id = ?`, [id]);
  return toReview(rows[0]);
}

const REVIEW_SELECT = `
  SELECT r.id, r.rating, r.comment, r.created_at, r.space_id, r.renter_id, r.hidden_at, r.hidden_reason,
         u.name AS renter_name, u.deleted_at AS renter_deleted, s.name AS space_name
    FROM reviews r JOIN users u ON u.id = r.renter_id JOIN spaces s ON s.id = r.space_id`;

/** Public: visible reviews of a live studio, newest first. */
export async function spaceReviews(ref: { id: number } | { slug: string }): Promise<Review[]> {
  const [spaces] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM spaces WHERE ${'id' in ref ? 'id' : 'slug'} = ? AND status = 'verified'`,
    ['id' in ref ? ref.id : ref.slug],
  );
  if (!spaces[0]) throw new HttpError(404, 'Space not found', 'space_not_found');
  const [rows] = await pool.query<RowDataPacket[]>(
    `${REVIEW_SELECT} WHERE r.space_id = ? AND r.hidden_at IS NULL ORDER BY r.id DESC LIMIT 100`,
    [spaces[0].id],
  );
  return rows.map(toReview);
}

/** The owner's studios' visible reviews (first name only, like the public page). */
export async function ownerReviews(ownerId: number): Promise<OwnerReview[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${REVIEW_SELECT} WHERE s.owner_id = ? AND r.hidden_at IS NULL ORDER BY r.id DESC LIMIT 200`,
    [ownerId],
  );
  return rows.map((r) => ({ ...toReview(r), spaceId: Number(r.space_id), spaceName: r.space_name }));
}

export async function adminReviews(hidden?: 'yes' | 'no'): Promise<AdminReview[]> {
  const where = hidden === 'yes' ? 'WHERE r.hidden_at IS NOT NULL' : hidden === 'no' ? 'WHERE r.hidden_at IS NULL' : '';
  const [rows] = await pool.query<RowDataPacket[]>(`${REVIEW_SELECT} ${where} ORDER BY r.id DESC LIMIT 200`);
  return rows.map((r) => ({
    ...toReview(r),
    spaceId: Number(r.space_id),
    spaceName: r.space_name,
    customer: { id: Number(r.renter_id), name: r.renter_deleted ? null : r.renter_name ?? null },
    hidden: Boolean(r.hidden_at),
    hiddenReason: r.hidden_reason ?? null,
  }));
}

export async function setHidden(adminId: number, reviewId: number, hide: boolean, reason?: string): Promise<void> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, space_id, hidden_at FROM reviews WHERE id = ? FOR UPDATE', [reviewId]);
    const r = rows[0];
    if (!r) throw new HttpError(404, 'Review not found', 'review_not_found');
    if (hide === Boolean(r.hidden_at)) return;
    if (hide) {
      await conn.execute('UPDATE reviews SET hidden_at = UTC_TIMESTAMP(), hidden_reason = ?, hidden_by = ? WHERE id = ?', [reason ?? null, adminId, reviewId]);
    } else {
      await conn.execute('UPDATE reviews SET hidden_at = NULL, hidden_reason = NULL, hidden_by = NULL WHERE id = ?', [reviewId]);
    }
    await refreshRating(conn, Number(r.space_id));
    await audit(conn, adminId, hide ? 'review_hide' : 'review_unhide', 'review', reviewId, hide ? { reason } : undefined);
  });
}
