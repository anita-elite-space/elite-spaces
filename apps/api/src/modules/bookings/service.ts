// Business logic for bookings. Keep SQL here, not in routes.
import crypto from 'node:crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MAX_RESCHEDULES,
  RESCHEDULE_MIN_HOURS,
  BOOKING_WINDOW_DAYS,
  COMMISSION_PERCENT,
  DISPUTE_WINDOW_AFTER_MINUTES,
  CHECKIN_WINDOW_AFTER_MINUTES,
  MAX_CHECKIN_PHOTOS,
  DISPUTE_WINDOW_BEFORE_MINUTES,
  quoteBooking,
  HOLD_MINUTES,
  REVIEW_WINDOW_DAYS,
  MAX_ACTIVE_HOLDS_PER_USER,
  type BookingView,
  type DisputeStatus,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import type { AuthUser } from '../../middleware/auth';
import { isSlotAligned, occupiedSlots } from '../../utils/slots';
import { commissionPaise as commissionOf } from '../../utils/money';
import { customerPrices } from '../spaces/service';
import { addMinutes, utcToIst } from '../../utils/time';

export interface HoldInput {
  userId: number;
  spaceId: number;
  startsAt: Date;
  durationMinutes: number;
  acceptDamageTerms?: true;
}

/**
 * Double-booking guard (MySQL has no range exclusion constraint):
 * every booking owns 30-minute rows in booking_slots with PRIMARY KEY (space_id, slot_start),
 * so inserting an overlapping slot fails with ER_DUP_ENTRY and the whole transaction rolls back.
 * The space row is also locked (FOR UPDATE), so holds for one space are processed one at a time;
 * the primary key remains the final guarantee.
 */
export async function createHold(input: HoldInput): Promise<BookingView> {
  const { userId, spaceId, startsAt, durationMinutes, acceptDamageTerms } = input;
  const endsAt = addMinutes(startsAt, durationMinutes);

  if (!isSlotAligned(startsAt)) throw new HttpError(400, 'Start time must be on the hour or half hour', 'invalid_start');
  if (startsAt.getTime() <= Date.now()) throw new HttpError(400, 'Start time must be in the future', 'start_in_past');
  if (startsAt.getTime() > Date.now() + BOOKING_WINDOW_DAYS * 86_400_000) {
    throw new HttpError(400, `Bookings open ${BOOKING_WINDOW_DAYS} days ahead`, 'too_far_ahead');
  }
  const local = utcToIst(startsAt);
  const startMin = local.minutes;
  const endMin = startMin + durationMinutes;
  if (endMin > 24 * 60) throw new HttpError(400, 'Bookings cannot cross midnight', 'crosses_midnight');

  const publicId = await withTransaction(async (conn) => {
    const [spaces] = await conn.query<RowDataPacket[]>(
      `SELECT id, owner_id, status, price_per_hour_paise, deposit_paise, min_booking_minutes, buffer_minutes
         FROM spaces WHERE id = ? FOR UPDATE`,
      [spaceId],
    );
    const space = spaces[0];
    if (!space || space.status !== 'verified') throw new HttpError(404, 'Space not found', 'space_not_found');
    if (Number(space.owner_id) === userId) throw new HttpError(403, 'You cannot book your own space', 'own_space');
    if (durationMinutes < Number(space.min_booking_minutes)) {
      throw new HttpError(400, `Minimum booking is ${space.min_booking_minutes} minutes`, 'below_minimum');
    }

    // Upheld damage not yet paid blocks new bookings (damage claims; kept here to avoid an import loop).
    const [[unpaid]] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM damage_claims WHERE renter_id = ? AND status = 'liable'", [userId]);
    if (Number(unpaid.n) > 0) {
      throw new HttpError(409, 'Please pay the outstanding damage amount (see your bookings) before making a new booking.', 'damage_unpaid');
    }
    const [[holds]] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM bookings WHERE renter_id = ? AND status = 'held' AND hold_expires_at > UTC_TIMESTAMP()",
      [userId],
    );
    if (Number(holds.n) >= MAX_ACTIVE_HOLDS_PER_USER) {
      throw new HttpError(429, 'You have too many bookings waiting for payment', 'too_many_holds');
    }

    // Must fit entirely inside one opening-hours rule for that local weekday.
    const [rules] = await conn.query<RowDataPacket[]>(
      `SELECT 1 FROM availability_rules
        WHERE space_id = ? AND weekday = ? AND TIME_TO_SEC(open_time) <= ? AND TIME_TO_SEC(close_time) >= ?
        LIMIT 1`,
      [spaceId, local.weekday, startMin * 60, endMin * 60],
    );
    if (!rules[0]) throw new HttpError(400, 'The space is closed at that time', 'outside_opening_hours');

    const [blocks] = await conn.query<RowDataPacket[]>(
      'SELECT 1 FROM availability_blocks WHERE space_id = ? AND starts_at < ? AND ends_at > ? LIMIT 1',
      [spaceId, endsAt, startsAt],
    );
    if (blocks[0]) throw new HttpError(409, 'That time is not available', 'slot_taken');

    const slots = occupiedSlots(startsAt, durationMinutes, Number(space.buffer_minutes));
    // Free expired holds overlapping this time, so their slots do not block for up to a minute until the job runs.
    await releaseExpiredHolds(conn, { spaceId, from: slots[0], to: addMinutes(slots[slots.length - 1], 1) });

    // Time-of-day prices (shared rules, also shown to the customer before paying); our commission is a share of it.
    const quote = quoteBooking(await customerPrices(conn, spaceId), Number(space.price_per_hour_paise), local.weekday, startMin, durationMinutes);
    const amountPaise = quote.amountPaise;
    const commissionPaise = commissionOf(amountPaise, COMMISSION_PERCENT);
    const id = crypto.randomUUID();
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO bookings (public_id, renter_id, space_id, starts_at, ends_at, duration_minutes,
                             amount_paise, commission_paise, deposit_paise, damage_terms_accepted_at, status, hold_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${acceptDamageTerms ? 'UTC_TIMESTAMP()' : 'NULL'}, 'held', UTC_TIMESTAMP() + INTERVAL ? MINUTE)`,
      [id, userId, spaceId, startsAt, endsAt, durationMinutes, amountPaise, commissionPaise, Number(space.deposit_paise ?? 0), HOLD_MINUTES],
    );
    try {
      await conn.query('INSERT INTO booking_slots (space_id, slot_start, booking_id) VALUES ?', [
        slots.map((s) => [spaceId, s, res.insertId]),
      ]);
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') {
        throw new HttpError(409, 'Someone just booked that time. Please pick another slot', 'slot_taken');
      }
      throw err;
    }
    return id;
  });
  return getBookingForUser(publicId, { id: userId, role: 'renter' });
}

/**
 * Cancels holds whose 10 minutes have passed and deletes their slots.
 * Optional range limits it to slots of one space in [from, to). Returns how many holds were expired.
 */
export async function releaseExpiredHolds(
  conn: PoolConnection,
  range?: { spaceId: number; from: Date; to: Date },
): Promise<number> {
  const [rows] = range
    ? await conn.query<RowDataPacket[]>(
        `SELECT DISTINCT b.id FROM bookings b JOIN booking_slots bs ON bs.booking_id = b.id
          WHERE bs.space_id = ? AND bs.slot_start >= ? AND bs.slot_start < ?
            AND b.status = 'held' AND b.hold_expires_at <= UTC_TIMESTAMP()
          FOR UPDATE`,
        [range.spaceId, range.from, range.to],
      )
    : await conn.query<RowDataPacket[]>(
        "SELECT id FROM bookings WHERE status = 'held' AND hold_expires_at <= UTC_TIMESTAMP() LIMIT 500 FOR UPDATE",
      );
  const ids = rows.map((r) => Number(r.id));
  if (ids.length === 0) return 0;
  await conn.query(
    `UPDATE bookings SET status = 'cancelled', cancelled_by = 'system', cancel_reason = 'hold_expired'
      WHERE id IN (?) AND status = 'held'`,
    [ids],
  );
  await conn.query('DELETE FROM booking_slots WHERE booking_id IN (?)', [ids]);
  return ids.length;
}

// ---------------------------------------------------------------- reads

/** An unexpired hold shows as 'held'; an expired one shows as 'cancelled' even before the job runs. */
export const BOOKING_COLUMNS = `
  b.public_id, b.space_id, s.name AS space_name, s.access_note, s.owner_id, b.renter_id, b.starts_at, b.ends_at,
  b.duration_minutes, b.amount_paise, b.hold_expires_at, b.created_at,
  CASE WHEN b.status = 'held' AND b.hold_expires_at <= UTC_TIMESTAMP() THEN 'cancelled' ELSE b.status END AS status,
  (SELECT p.captured_at FROM payments p WHERE p.booking_id = b.id AND p.status IN ('paid', 'refunded') ORDER BY p.id DESC LIMIT 1) AS paid_at,
  (SELECT JSON_OBJECT('amount', r.amount_paise, 'fee', r.fee_paise, 'feeTo', r.fee_charged_to, 'status', r.status)
     FROM refunds r WHERE r.booking_id = b.id AND r.purpose = 'booking' ORDER BY r.id DESC LIMIT 1) AS refund_json,
  b.deposit_paise, b.deposit_settled_at,
  (SELECT JSON_OBJECT('amount', r.amount_paise, 'status', r.status)
     FROM refunds r WHERE r.booking_id = b.id AND r.purpose = 'deposit' ORDER BY r.id DESC LIMIT 1) AS deposit_refund_json,
  (SELECT JSON_OBJECT('id', dc.id, 'status', dc.status, 'kept', dc.deposit_used_paise) FROM damage_claims dc WHERE dc.booking_id = b.id) AS damage_json,
  (SELECT COUNT(*) FROM booking_checkin_files cf WHERE cf.booking_id = b.id) AS checkin_count,
  (SELECT rv.rating FROM reviews rv WHERE rv.booking_id = b.id) AS review_rating,
  (b.status = 'completed' AND b.ends_at > UTC_TIMESTAMP() - INTERVAL ${REVIEW_WINDOW_DAYS} DAY
     AND NOT EXISTS (SELECT 1 FROM reviews rv2 WHERE rv2.booking_id = b.id)) AS can_review,
  (SELECT JSON_OBJECT('id', d.id, 'status', d.status) FROM booking_disputes d WHERE d.booking_id = b.id) AS dispute_json,
  b.reschedule_count,
  (SELECT JSON_OBJECT('id', rr.id, 'newStartsAt', DATE_FORMAT(rr.new_starts_at, '%Y-%m-%dT%H:%i:%s.000Z'),
          'newEndsAt', DATE_FORMAT(rr.new_ends_at, '%Y-%m-%dT%H:%i:%s.000Z'), 'respondBy', DATE_FORMAT(rr.respond_by, '%Y-%m-%dT%H:%i:%s.000Z'))
     FROM booking_reschedules rr WHERE rr.booking_id = b.id AND rr.status = 'pending' LIMIT 1) AS reschedule_json`;

/** Short, readable code from the booking's public id, shown to the customer and the studio. */
export const bookingCode = (publicId: string) => `ES-${publicId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

export function toView(r: RowDataPacket): BookingView {
  return {
    id: r.public_id,
    spaceId: Number(r.space_id),
    spaceName: r.space_name,
    startsAt: (r.starts_at as Date).toISOString(),
    endsAt: (r.ends_at as Date).toISOString(),
    durationMinutes: Number(r.duration_minutes),
    amountPaise: Number(r.amount_paise),
    status: r.status,
    holdExpiresAt: r.status === 'held' && r.hold_expires_at ? (r.hold_expires_at as Date).toISOString() : null,
    reschedule: (() => {
      const pending = jsonOf<{ id: number; newStartsAt: string; newEndsAt: string; respondBy: string }>(r.reschedule_json);
      const count = Number(r.reschedule_count ?? 0);
      return {
        canReschedule: r.status === 'confirmed' && !pending && count < MAX_RESCHEDULES && (r.starts_at as Date).getTime() - Date.now() >= RESCHEDULE_MIN_HOURS * 3_600_000,
        remaining: Math.max(0, MAX_RESCHEDULES - count),
        pending: pending ? { ...pending, id: Number(pending.id) } : null,
      };
    })(),
    // How to get in: only once the booking is confirmed, until it ends.
    accessNote: r.status === 'confirmed' && (r.ends_at as Date).getTime() > Date.now() ? (r.access_note ?? null) : null,
    createdAt: (r.created_at as Date).toISOString(),
    code: bookingCode(r.public_id),
    paidAt: r.paid_at ? (r.paid_at as Date).toISOString() : null,
    refund: parseRefund(r.refund_json),
    reviewRating: r.review_rating === null || r.review_rating === undefined ? null : Number(r.review_rating),
    canReview: Boolean(Number(r.can_review)),
    dispute: disputeOf(r.dispute_json),
    // "Space not ready" can be reported from 15 min before to 30 min after the start (one report per booking).
    canReportIssue:
      (r.status === 'confirmed' || r.status === 'completed') && !r.dispute_json &&
      Date.now() >= (r.starts_at as Date).getTime() - DISPUTE_WINDOW_BEFORE_MINUTES * 60_000 &&
      Date.now() <= (r.starts_at as Date).getTime() + DISPUTE_WINDOW_AFTER_MINUTES * 60_000,
    depositPaise: Number(r.deposit_paise ?? 0),
    deposit: depositOf(r),
    // Customers only see a damage claim once our team has forwarded it.
    damageClaimId: (() => {
      const d = jsonOf<{ id: number; status: string }>(r.damage_json);
      return d && !['with_team', 'rejected'].includes(d.status) ? Number(d.id) : null;
    })(),
    canAddCheckinPhotos:
      (r.status === 'confirmed' || r.status === 'completed') && Number(r.checkin_count ?? 0) < MAX_CHECKIN_PHOTOS &&
      Date.now() >= (r.starts_at as Date).getTime() - DISPUTE_WINDOW_BEFORE_MINUTES * 60_000 &&
      Date.now() <= (r.starts_at as Date).getTime() + CHECKIN_WINDOW_AFTER_MINUTES * 60_000,
  };
}

const jsonOf = <T>(raw: unknown): T | null => (raw == null ? null : ((typeof raw === 'string' ? JSON.parse(raw) : raw) as T));

/** Where the refundable deposit is (null when the booking had none or was never paid). */
function depositOf(r: RowDataPacket): BookingView['deposit'] {
  const amount = Number(r.deposit_paise ?? 0);
  if (amount <= 0 || !r.paid_at) return null;
  const refund = jsonOf<{ amount: number; status: string }>(r.deposit_refund_json);
  const kept = Number(jsonOf<{ kept: number | null }>(r.damage_json)?.kept ?? 0);
  if (refund) return { status: refund.status === 'processed' ? 'refunded' : 'refund_pending', refundPaise: Number(refund.amount), keptPaise: kept };
  return { status: r.deposit_settled_at ? 'refunded' : 'held', refundPaise: r.deposit_settled_at ? 0 : null, keptPaise: kept };
}

function parseRefund(raw: unknown): BookingView['refund'] {
  if (!raw) return null;
  const j = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { amount: number; fee: number; feeTo: 'customer' | 'owner'; status: 'pending' | 'processed' | 'failed' };
  return { amountPaise: Number(j.amount), feePaise: Number(j.fee), feeChargedTo: j.feeTo, status: j.status };
}

export async function listMyBookings(userId: number): Promise<BookingView[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${BOOKING_COLUMNS}
       FROM bookings b JOIN spaces s ON s.id = b.space_id
      WHERE b.renter_id = ?
      ORDER BY b.starts_at DESC
      LIMIT 100`,
    [userId],
  );
  return rows.map(toView);
}

/**
 * Visible to the renter and admins. Owners use the owner endpoints, which leave out amounts and contact details.
 * Anyone else gets 404 (not 403) so ids reveal nothing.
 */
export async function getBookingForUser(publicId: string, user: AuthUser): Promise<BookingView> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.public_id = ?`,
    [publicId],
  );
  const r = rows[0];
  const allowed = r && (Number(r.renter_id) === user.id || user.role === 'admin');
  if (!allowed) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return toView(r);
}

/** Renter cancels their own hold before paying. Paid bookings are cancelled through the refund flow (payments step). */
export async function cancelHold(publicId: string, userId: number): Promise<BookingView> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT id, renter_id, status FROM bookings WHERE public_id = ? FOR UPDATE',
      [publicId],
    );
    const b = rows[0];
    if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (b.status !== 'held') throw new HttpError(409, 'Only a booking waiting for payment can be cancelled here', 'not_cancellable');
    await conn.execute(
      "UPDATE bookings SET status = 'cancelled', cancelled_by = 'renter', cancel_reason = 'renter_cancelled_hold' WHERE id = ?",
      [b.id],
    );
    await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [b.id]);
  });
  return getBookingForUser(publicId, { id: userId, role: 'renter' });
}

function disputeOf(json: unknown): { id: number; status: DisputeStatus } | null {
  if (json == null) return null;
  const j = (typeof json === 'string' ? JSON.parse(json) : json) as { id: number; status: DisputeStatus };
  return { id: Number(j.id), status: j.status };
}
