// Closing a space for good (sold / no longer renting) and deleting drafts.
// - Owner asks to close: status 'closing' at once (hidden from search, no new bookings); upcoming bookings are honoured.
// - Our team approves (closes now, or after the last upcoming booking via the job) or declines (back as it was).
// - The owner can cancel the request until it is approved.
// - Drafts (never live, never booked) can be deleted by their owner, with their photo files.
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { ClosingStatement, CloseReason, SpaceType } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findSensitiveInfo, SENSITIVE_MESSAGE } from '../../utils/sensitiveInfo';
import { notifySpace } from '../notifications/service';
import { addReviewEntry, scopedSpace, type SpaceScope } from './service';
import { parseActivities } from '../spaces/service';

type Db = PoolConnection | typeof pool;

/** Upcoming bookings that still hold the space (closing waits for these). */
export async function upcomingBookingCount(db: Db, spaceId: number): Promise<number> {
  const [[row]] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM bookings WHERE space_id = ? AND ends_at > UTC_TIMESTAMP()
        AND (status IN ('awaiting_owner', 'confirmed') OR (status = 'held' AND hold_expires_at > UTC_TIMESTAMP()))`,
    [spaceId],
  );
  return Number(row.n);
}

const CLOSABLE = ['verified', 'suspended', 'pending_review', 'bg_approved'];

export async function requestClose(scope: SpaceScope, spaceId: number, body: { reason: CloseReason; note?: string }): Promise<void> {
  if (body.note && findSensitiveInfo(body.note)) throw new HttpError(400, SENSITIVE_MESSAGE, 'sensitive_info');
  await withTransaction(async (conn) => {
    const s = await scopedSpace(conn, scope, spaceId, true);
    if (s.status === 'draft') throw new HttpError(409, 'A draft can simply be deleted.', 'is_draft');
    if (!CLOSABLE.includes(s.status)) throw new HttpError(409, 'This space is already closing or closed.', 'already_closing');
    await conn.execute(
      `UPDATE spaces SET status = 'closing', status_before_close = ?, close_reason = ?, close_note = ?,
              close_requested_at = UTC_TIMESTAMP(), close_approved_at = NULL WHERE id = ?`,
      [s.status, body.reason, body.note ?? null, spaceId],
    );
    await addReviewEntry(conn, { spaceId, authorId: scope.actorId, role: 'owner', kind: 'close_requested', text: body.note ?? null });
    await audit(conn, scope.actorId, 'space_close_request', 'space', spaceId, { reason: body.reason, from: s.status });
    await notifySpace(conn, spaceId, 'close_requested', body.note);
  });
}

/** Back to how it was before the request (owner cancels or our team declines). */
async function restore(conn: PoolConnection, spaceId: number, previous: string | null) {
  await conn.execute(
    `UPDATE spaces SET status = ?, status_before_close = NULL, close_reason = NULL, close_note = NULL,
            close_requested_at = NULL, close_approved_at = NULL WHERE id = ?`,
    [previous ?? 'suspended', spaceId],
  );
}

export async function cancelClose(scope: SpaceScope, spaceId: number): Promise<void> {
  await withTransaction(async (conn) => {
    const s = await scopedSpace(conn, scope, spaceId, true);
    if (s.status !== 'closing') throw new HttpError(409, 'This space has no closure request.', 'not_closing');
    if (s.close_approved_at) throw new HttpError(409, 'Our team already approved the closure. Please chat with us to undo it.', 'close_approved');
    await restore(conn, spaceId, s.status_before_close);
    await addReviewEntry(conn, { spaceId, authorId: scope.actorId, role: 'owner', kind: 'close_cancelled' });
    await audit(conn, scope.actorId, 'space_close_cancel', 'space', spaceId);
  });
}

async function lockClosing(conn: PoolConnection, spaceId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status, status_before_close, close_approved_at FROM spaces WHERE id = ? FOR UPDATE', [spaceId]);
  const s = rows[0];
  if (!s) throw new HttpError(404, 'Space not found', 'space_not_found');
  if (s.status !== 'closing') throw new HttpError(409, 'This space has no closure request.', 'not_closing');
  if (s.close_approved_at) throw new HttpError(409, 'The closure is already approved.', 'close_approved');
  return s;
}

/** Our team approves: closed now when nothing is booked ahead, otherwise after the last upcoming booking. */
export async function approveClose(adminId: number, spaceId: number): Promise<void> {
  await withTransaction(async (conn) => {
    await lockClosing(conn, spaceId);
    const upcoming = await upcomingBookingCount(conn, spaceId);
    if (upcoming === 0) {
      await conn.execute("UPDATE spaces SET status = 'closed', close_approved_at = UTC_TIMESTAMP() WHERE id = ?", [spaceId]);
      await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'closed' });
      await audit(conn, adminId, 'space_close_approve', 'space', spaceId, { closedNow: true });
      await notifySpace(conn, spaceId, 'closed');
    } else {
      await conn.execute('UPDATE spaces SET close_approved_at = UTC_TIMESTAMP() WHERE id = ?', [spaceId]);
      await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'close_approved', text: `${upcoming} upcoming booking(s) will go ahead first.` });
      await audit(conn, adminId, 'space_close_approve', 'space', spaceId, { upcoming });
      await notifySpace(conn, spaceId, 'close_approved', String(upcoming));
    }
  });
}

export async function declineClose(adminId: number, spaceId: number, reason: string): Promise<void> {
  await withTransaction(async (conn) => {
    const s = await lockClosing(conn, spaceId);
    await restore(conn, spaceId, s.status_before_close);
    await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'close_declined', text: reason });
    await audit(conn, adminId, 'space_close_decline', 'space', spaceId, { reason });
    await notifySpace(conn, spaceId, 'close_declined', reason);
  });
}

/** Job (every 15 minutes): approved closures whose last upcoming booking is over become 'closed'. */
export async function finalizeClosures(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>("SELECT id FROM spaces WHERE status = 'closing' AND close_approved_at IS NOT NULL LIMIT 200");
  let closed = 0;
  for (const row of due) {
    const done = await withTransaction(async (conn) => {
      const [[s]] = await conn.query<RowDataPacket[]>('SELECT status, close_approved_at FROM spaces WHERE id = ? FOR UPDATE', [row.id]);
      if (!s || s.status !== 'closing' || !s.close_approved_at) return false;
      if ((await upcomingBookingCount(conn, Number(row.id))) > 0) return false;
      await conn.execute("UPDATE spaces SET status = 'closed' WHERE id = ?", [row.id]);
      await addReviewEntry(conn, { spaceId: Number(row.id), authorId: null, role: 'system', kind: 'closed' });
      await audit(conn, null, 'space_closed', 'space', Number(row.id));
      await notifySpace(conn, Number(row.id), 'closed');
      return true;
    });
    if (done) closed += 1;
  }
  return closed;
}

/** Deletes a draft that was never live or booked, with its photo files. */
export async function deleteDraft(scope: SpaceScope, spaceId: number): Promise<void> {
  const keys = await withTransaction(async (conn) => {
    const s = await scopedSpace(conn, scope, spaceId, true);
    if (s.status !== 'draft') throw new HttpError(409, 'Only a draft can be deleted. To stop renting a live space, close it instead.', 'not_draft');
    const [[b]] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM bookings WHERE space_id = ?', [spaceId]);
    if (Number(b.n) > 0) throw new HttpError(409, 'This space has bookings, so it cannot be deleted. Close it instead.', 'has_bookings');
    const [photos] = await conn.query<RowDataPacket[]>('SELECT storage_key, thumb_key FROM space_photos WHERE space_id = ? AND storage_key IS NOT NULL', [spaceId]);
    await audit(conn, scope.actorId, 'space_delete', 'space', spaceId, { name: s.name });
    await conn.execute('DELETE FROM spaces WHERE id = ?', [spaceId]);
    return photos.flatMap((p) => [p.storage_key, p.thumb_key].filter(Boolean).map(String));
  });
  await Promise.all(keys.map((k) => storage.remove(k).catch((err) => console.error('[spaces] could not remove photo file', k, err))));
}

// ---------------------------------------------------------------- closing statement

/** UTC time -> India month "YYYY-MM" in SQL (fixed +05:30 offset; India has no daylight saving). */
const IST_MONTH = (col: string) => `DATE_FORMAT(CONVERT_TZ(${col}, '+00:00', '+05:30'), '%Y-%m')`;

/**
 * The closing statement of a closed space. Owners: only their own (scope); admins: any. Month by month, counted like
 * the weekly payouts: bookings by end (or dispute decision), fees charged to the space by refund date, damage
 * compensation by decision (deposit) or payment (link). Only booking counts and net earnings are returned.
 */
export async function closingStatement(scope: SpaceScope, spaceId: number): Promise<ClosingStatement> {
  const s = await scopedSpace(pool, scope, spaceId);
  if (s.status !== 'closed') throw new HttpError(409, 'The closing statement is ready once the space is closed.', 'not_closed');

  const earnedWhen = 'GREATEST(b.ends_at, COALESCE(d.decided_at, b.ends_at))';
  const [earned] = await pool.query<RowDataPacket[]>(
    `SELECT ${IST_MONTH(earnedWhen)} AS month, COUNT(*) AS n,
            SUM(b.amount_paise - COALESCE((SELECT SUM(r.amount_paise) FROM refunds r WHERE r.booking_id = b.id AND r.purpose = 'booking'), 0)
                - b.commission_paise) AS amount
       FROM bookings b LEFT JOIN booking_disputes d ON d.booking_id = b.id
      WHERE b.space_id = ? AND b.status IN ('completed', 'no_show') AND (d.id IS NULL OR d.status IN ('partial', 'rejected'))
      GROUP BY month`,
    [spaceId],
  );
  const [fees] = await pool.query<RowDataPacket[]>(
    `SELECT ${IST_MONTH('r.created_at')} AS month, SUM(r.fee_paise) AS amount
       FROM refunds r JOIN bookings b ON b.id = r.booking_id
      WHERE b.space_id = ? AND r.fee_charged_to = 'owner'
      GROUP BY month`,
    [spaceId],
  );
  const [damage] = await pool.query<RowDataPacket[]>(
    `SELECT month, SUM(amount) AS amount FROM (
       SELECT ${IST_MONTH('dc.decided_at')} AS month, dc.deposit_used_paise AS amount
         FROM damage_claims dc JOIN bookings b ON b.id = dc.booking_id WHERE b.space_id = ? AND dc.deposit_used_paise > 0
       UNION ALL
       SELECT ${IST_MONTH('dc.paid_at')} AS month, dc.link_amount_paise AS amount
         FROM damage_claims dc JOIN bookings b ON b.id = dc.booking_id WHERE b.space_id = ? AND dc.status = 'paid' AND dc.link_amount_paise > 0
     ) x GROUP BY month`,
    [spaceId, spaceId],
  );

  const months = new Map<string, { bookings: number; earningsPaise: number }>();
  const at = (m: string) => months.get(m) ?? months.set(m, { bookings: 0, earningsPaise: 0 }).get(m)!;
  for (const r of earned) {
    const m = at(String(r.month));
    m.bookings += Number(r.n);
    m.earningsPaise += Number(r.amount ?? 0);
  }
  for (const r of fees) at(String(r.month)).earningsPaise -= Number(r.amount ?? 0);
  for (const r of damage) at(String(r.month)).earningsPaise += Number(r.amount ?? 0);
  const list = [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v }));

  const [[live]] = await pool.query<RowDataPacket[]>(
    "SELECT MIN(created_at) AS at FROM audit_log WHERE entity = 'space' AND entity_id = ? AND action IN ('space_verify', 'space_publish')",
    [spaceId],
  );
  const [[closed]] = await pool.query<RowDataPacket[]>(
    "SELECT MAX(created_at) AS at FROM space_review_notes WHERE space_id = ? AND kind = 'closed'",
    [spaceId],
  );
  const closedAt = (closed?.at ?? s.close_approved_at ?? s.updated_at) as Date;
  return {
    spaceId,
    name: s.name,
    address: s.address,
    locality: s.locality,
    city: s.city,
    activities: parseActivities(s.activities, s.space_type) as SpaceType[],
    areaSqft: s.area_sqft === null ? null : Number(s.area_sqft),
    capacity: s.capacity === null ? null : Number(s.capacity),
    liveFrom: live?.at ? (live.at as Date).toISOString() : null,
    closedAt: closedAt.toISOString(),
    closeReason: s.close_reason ?? null,
    months: list,
    totalBookings: list.reduce((n, m) => n + m.bookings, 0),
    totalEarningsPaise: list.reduce((n, m) => n + m.earningsPaise, 0),
  };
}
