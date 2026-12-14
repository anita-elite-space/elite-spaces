// Rescheduling a confirmed booking (customer). Rules:
// - at least RESCHEDULE_MIN_HOURS before the booking starts, and the new time at least that far ahead too;
// - same space, same length, and exactly the same price (time-of-day prices); within RESCHEDULE_WINDOW_DAYS of the
//   original date; at most MAX_RESCHEDULES times; one request at a time;
// - instant-booking spaces: moved at once (old slots freed, new slots taken, in one transaction);
// - spaces where the owner approves: the new slots are held ('pending') until the owner approves (old slots freed)
//   or declines / does not answer within RESCHEDULE_RESPONSE_HOURS (new slots freed; the old time stays).
// No double booking: new slots go into booking_slots (primary key space + slot start); a duplicate = "just taken".
// Owners see only the customer's first name and the booking code. Every step is audited.
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  MAX_RESCHEDULES,
  quoteBooking,
  RESCHEDULE_MIN_HOURS,
  RESCHEDULE_RESPONSE_HOURS,
  RESCHEDULE_WINDOW_DAYS,
  SLOT_MINUTES,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { isSlotAligned, occupiedSlots } from '../../utils/slots';
import { addMinutes, istToUtc, utcToIst } from '../../utils/time';
import { customerPrices } from '../spaces/service';
import { notify } from '../notifications/service';
import { bookingCode } from './service';

const HOUR = 3_600_000;
const DAY = 86_400_000;
type Db = PoolConnection | typeof pool;

const when = (d: Date) =>
  d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const firstName = (name: unknown, deleted: unknown) => (!deleted && String(name ?? '').trim().split(/\s+/)[0]) || 'A customer';
const key = (d: Date) => d.getTime();

/** Locks the customer's booking with what the rules need. */
async function lockBooking(conn: PoolConnection, publicId: string, renterId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT b.id, b.public_id, b.renter_id, b.space_id, b.starts_at, b.ends_at, b.duration_minutes, b.amount_paise, b.status,
            b.reschedule_count, s.owner_id, s.name AS space_name, s.instant_book, s.buffer_minutes, s.price_per_hour_paise,
            u.name AS renter_name, u.deleted_at AS renter_deleted
       FROM bookings b JOIN spaces s ON s.id = b.space_id JOIN users u ON u.id = b.renter_id
      WHERE b.public_id = ? AND b.renter_id = ? FOR UPDATE`,
    [publicId, renterId],
  );
  if (!rows[0]) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return rows[0];
}

async function pendingOf(db: Db, bookingId: number): Promise<RowDataPacket | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM booking_reschedules WHERE booking_id = ? AND status = 'pending' LIMIT 1", [bookingId]);
  return rows[0] ?? null;
}

/** Can this booking be moved now? Returns the reason it cannot (null = yes). */
export function rescheduleBlocker(b: { status: string; starts_at: Date; reschedule_count: number }, hasPending: boolean): string | null {
  if (b.status !== 'confirmed') return 'Only confirmed bookings can be rescheduled.';
  if (hasPending) return 'Your reschedule request is waiting for the space owner.';
  if (Number(b.reschedule_count) >= MAX_RESCHEDULES) return `A booking can be rescheduled at most ${MAX_RESCHEDULES} times.`;
  if ((b.starts_at as Date).getTime() - Date.now() < RESCHEDULE_MIN_HOURS * HOUR) {
    return `Bookings can be rescheduled up to ${RESCHEDULE_MIN_HOURS} hours before they start.`;
  }
  return null;
}

/** Earliest and latest local dates the new time may be on. */
function dateWindow(oldStart: Date): { from: string; to: string } {
  const orig = utcToIst(oldStart).date;
  const shift = (n: number) => new Date(Date.parse(`${orig}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const earliest = utcToIst(new Date(Date.now() + RESCHEDULE_MIN_HOURS * HOUR)).date;
  const from = shift(-RESCHEDULE_WINDOW_DAYS) < earliest ? earliest : shift(-RESCHEDULE_WINDOW_DAYS);
  return { from, to: shift(RESCHEDULE_WINDOW_DAYS) };
}

/**
 * Checks a new start time against every rule except slot clashes (the database decides those). Returns the slots it
 * would occupy (booked time + cleaning time).
 */
interface DayData {
  rules: { weekday: number; open: number; close: number }[];
  blocks: { starts: number; ends: number }[];
  prices: Awaited<ReturnType<typeof customerPrices>>;
}

/** Opening hours, blocks and prices of a space, loaded once (for listing a whole day's options). */
async function loadDayData(db: Db, spaceId: number, from: Date, to: Date): Promise<DayData> {
  const [rules] = await db.query<RowDataPacket[]>(
    'SELECT weekday, TIME_TO_SEC(open_time) AS o, TIME_TO_SEC(close_time) AS c FROM availability_rules WHERE space_id = ?',
    [spaceId],
  );
  const [blocks] = await db.query<RowDataPacket[]>('SELECT starts_at, ends_at FROM availability_blocks WHERE space_id = ? AND starts_at < ? AND ends_at > ?', [
    spaceId, to, from,
  ]);
  return {
    rules: rules.map((r) => ({ weekday: Number(r.weekday), open: Number(r.o), close: Number(r.c) })),
    blocks: blocks.map((r) => ({ starts: (r.starts_at as Date).getTime(), ends: (r.ends_at as Date).getTime() })),
    prices: await customerPrices(db, spaceId),
  };
}

async function checkNewTime(db: Db, b: RowDataPacket, newStart: Date, day?: DayData): Promise<Date[]> {
  const duration = Number(b.duration_minutes);
  const newEnd = addMinutes(newStart, duration);
  if (!isSlotAligned(newStart)) throw new HttpError(400, 'Start time must be on the hour or half hour', 'invalid_start');
  if (newStart.getTime() === (b.starts_at as Date).getTime()) throw new HttpError(400, 'That is the current time of your booking.', 'same_time');
  if (newStart.getTime() - Date.now() < RESCHEDULE_MIN_HOURS * HOUR) {
    throw new HttpError(400, `The new time must be at least ${RESCHEDULE_MIN_HOURS} hours from now.`, 'too_soon');
  }
  const local = utcToIst(newStart);
  const { from, to } = dateWindow(b.starts_at as Date);
  if (local.date < from || local.date > to) {
    throw new HttpError(400, `Choose a day within ${RESCHEDULE_WINDOW_DAYS} days of your original booking.`, 'outside_window');
  }
  if (local.minutes + duration > 24 * 60) throw new HttpError(400, 'Bookings cannot cross midnight', 'crosses_midnight');
  const d = day ?? (await loadDayData(db, Number(b.space_id), newStart, newEnd));
  const open = d.rules.some((r) => r.weekday === local.weekday && r.open <= local.minutes * 60 && r.close >= (local.minutes + duration) * 60);
  if (!open) throw new HttpError(400, 'The space is closed at that time', 'outside_opening_hours');
  if (d.blocks.some((x) => x.starts < newEnd.getTime() && x.ends > newStart.getTime())) throw new HttpError(409, 'That time is not available', 'slot_taken');
  const quote = quoteBooking(d.prices, Number(b.price_per_hour_paise), local.weekday, local.minutes, duration);
  if (quote.amountPaise !== Number(b.amount_paise)) {
    throw new HttpError(400, 'That time has a different price. You can move only to times with the same price.', 'different_price');
  }
  return occupiedSlots(newStart, duration, Number(b.buffer_minutes));
}

/** Adds slots for this booking; a slot someone else holds = "just taken". */
async function takeSlots(conn: PoolConnection, b: RowDataPacket, slots: Date[]) {
  if (!slots.length) return;
  try {
    await conn.query('INSERT INTO booking_slots (space_id, slot_start, booking_id) VALUES ?', [slots.map((s) => [b.space_id, s, b.id])]);
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw new HttpError(409, 'That time was just taken. Please pick another.', 'slot_taken');
    throw err;
  }
}

async function ownSlots(conn: PoolConnection, bookingId: number): Promise<Date[]> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT slot_start FROM booking_slots WHERE booking_id = ?', [bookingId]);
  return rows.map((r) => r.slot_start as Date);
}

/** Free start times for moving this booking on one day (same length, same price, all rules applied). */
export async function rescheduleOptions(publicId: string, renterId: number, date: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.id, b.space_id, b.starts_at, b.duration_minutes, b.amount_paise, b.status, b.reschedule_count, s.buffer_minutes, s.price_per_hour_paise
       FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.public_id = ? AND b.renter_id = ?`,
    [publicId, renterId],
  );
  const b = rows[0];
  if (!b) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  const blocker = rescheduleBlocker(b as never, Boolean(await pendingOf(pool, Number(b.id))));
  const window = dateWindow(b.starts_at as Date);
  if (blocker) return { date, window, blocker, slots: [] as { startsAt: string; endsAt: string }[] };
  if (date < window.from || date > window.to) return { date, window, blocker: null, slots: [] };

  const dayStart = istToUtc(date, 0);
  const dayEnd = addMinutes(dayStart, 24 * 60 + 240); // cleaning time may run past midnight
  const [taken] = await pool.query<RowDataPacket[]>(
    `SELECT bs.slot_start FROM booking_slots bs JOIN bookings x ON x.id = bs.booking_id
      WHERE bs.space_id = ? AND bs.slot_start >= ? AND bs.slot_start < ? AND bs.booking_id <> ?
        AND NOT (x.status = 'held' AND x.hold_expires_at <= UTC_TIMESTAMP())`,
    [b.space_id, dayStart, dayEnd, b.id],
  );
  const busy = new Set(taken.map((r) => key(r.slot_start as Date)));
  const day = await loadDayData(pool, Number(b.space_id), dayStart, dayEnd);
  const out: { startsAt: string; endsAt: string }[] = [];
  for (let m = 0; m < 24 * 60; m += SLOT_MINUTES) {
    const start = addMinutes(dayStart, m);
    try {
      const slots = await checkNewTime(pool, b, start, day);
      if (slots.every((s) => !busy.has(key(s)))) out.push({ startsAt: start.toISOString(), endsAt: addMinutes(start, Number(b.duration_minutes)).toISOString() });
    } catch {
      // not allowed at this time
    }
  }
  return { date, window, blocker: null, slots: out };
}

/** Customer moves (instant-booking space) or asks to move (owner approves) a confirmed booking. */
export async function requestReschedule(publicId: string, renterId: number, newStart: Date): Promise<{ status: 'moved' | 'pending' }> {
  return withTransaction(async (conn) => {
    const b = await lockBooking(conn, publicId, renterId);
    // Lock the space too, like a new hold, so two changes to the same space cannot slip past each other.
    await conn.query('SELECT id FROM spaces WHERE id = ? FOR UPDATE', [b.space_id]);
    const blocker = rescheduleBlocker(b as never, Boolean(await pendingOf(conn, Number(b.id))));
    if (blocker) throw new HttpError(409, blocker, 'cannot_reschedule');
    const newSlots = await checkNewTime(conn, b, newStart);
    const newEnd = addMinutes(newStart, Number(b.duration_minutes));
    const old = await ownSlots(conn, Number(b.id));
    const oldKeys = new Set(old.map(key));
    const code = bookingCode(b.public_id);
    const who = firstName(b.renter_name, b.renter_deleted);

    if (b.instant_book) {
      // Free the old time and take the new one together; any clash rolls everything back.
      await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [b.id]);
      await takeSlots(conn, b, newSlots);
      await conn.execute('UPDATE bookings SET starts_at = ?, ends_at = ?, reschedule_count = reschedule_count + 1 WHERE id = ?', [newStart, newEnd, b.id]);
      await conn.execute(
        `INSERT INTO booking_reschedules (booking_id, old_starts_at, old_ends_at, new_starts_at, new_ends_at, status, requested_by, decided_at)
         VALUES (?, ?, ?, ?, ?, 'approved', ?, UTC_TIMESTAMP())`,
        [b.id, b.starts_at, b.ends_at, newStart, newEnd, renterId],
      );
      await audit(conn, renterId, 'booking_reschedule', 'booking', Number(b.id), { from: b.starts_at, to: newStart, instant: true });
      await notify(conn, Number(b.owner_id), {
        kind: 'booking_rescheduled',
        title: 'Booking moved',
        body: `${who} moved booking ${code} at "${b.space_name}" from ${when(b.starts_at)} to ${when(newStart)}.`,
        link: '/owner/bookings',
      });
      return { status: 'moved' as const };
    }

    // Owner approves: hold the new slots (those the booking does not already have) until they answer.
    await takeSlots(conn, b, newSlots.filter((s) => !oldKeys.has(key(s))));
    const respondBy = new Date(Math.min(Date.now() + RESCHEDULE_RESPONSE_HOURS * HOUR, (b.starts_at as Date).getTime() - HOUR, newStart.getTime() - HOUR));
    await conn.execute(
      `INSERT INTO booking_reschedules (booking_id, old_starts_at, old_ends_at, new_starts_at, new_ends_at, status, respond_by, requested_by)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [b.id, b.starts_at, b.ends_at, newStart, newEnd, respondBy, renterId],
    );
    await audit(conn, renterId, 'booking_reschedule_request', 'booking', Number(b.id), { from: b.starts_at, to: newStart });
    await notify(conn, Number(b.owner_id), {
      kind: 'booking_reschedule_request',
      title: 'Reschedule request',
      body: `${who} asks to move booking ${code} at "${b.space_name}" from ${when(b.starts_at)} to ${when(newStart)}. Please answer by ${when(respondBy)}.`,
      link: '/owner/bookings',
    });
    return { status: 'pending' as const };
  });
}

/** Ends a pending request: frees the new slots the booking did not have before. */
async function closeRequest(conn: PoolConnection, r: RowDataPacket, status: 'declined' | 'expired' | 'cancelled', actorId: number | null, reason?: string) {
  const [[b]] = await conn.query<RowDataPacket[]>('SELECT b.id, s.buffer_minutes, b.duration_minutes FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.id = ?', [r.booking_id]);
  const keep = occupiedSlots(r.old_starts_at as Date, Number(b.duration_minutes), Number(b.buffer_minutes));
  await conn.query('DELETE FROM booking_slots WHERE booking_id = ? AND slot_start NOT IN (?)', [r.booking_id, keep]);
  await conn.execute('UPDATE booking_reschedules SET status = ?, decided_by = ?, decided_at = UTC_TIMESTAMP(), decline_reason = ? WHERE id = ?', [
    status, actorId, reason ?? null, r.id,
  ]);
}

async function lockRequestForOwner(conn: PoolConnection, ownerId: number, requestId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT r.*, b.public_id, b.renter_id, b.status AS booking_status, b.duration_minutes, s.buffer_minutes, s.name AS space_name
       FROM booking_reschedules r JOIN bookings b ON b.id = r.booking_id JOIN spaces s ON s.id = b.space_id
      WHERE r.id = ? AND s.owner_id = ? FOR UPDATE`,
    [requestId, ownerId],
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, 'Request not found', 'request_not_found');
  if (r.status !== 'pending' || r.booking_status !== 'confirmed') throw new HttpError(409, 'This request is no longer open.', 'not_pending');
  if ((r.respond_by as Date).getTime() <= Date.now()) throw new HttpError(409, 'The time to answer has passed; the booking keeps its time.', 'response_deadline_passed');
  return r;
}

/** Owner approves: the booking moves; its old slots are freed. */
export async function approveReschedule(ownerId: number, requestId: number): Promise<void> {
  await withTransaction(async (conn) => {
    const r = await lockRequestForOwner(conn, ownerId, requestId);
    const keep = occupiedSlots(r.new_starts_at as Date, Number(r.duration_minutes), Number(r.buffer_minutes));
    await conn.query('DELETE FROM booking_slots WHERE booking_id = ? AND slot_start NOT IN (?)', [r.booking_id, keep]);
    await conn.execute('UPDATE bookings SET starts_at = ?, ends_at = ?, reschedule_count = reschedule_count + 1 WHERE id = ?', [
      r.new_starts_at, r.new_ends_at, r.booking_id,
    ]);
    await conn.execute("UPDATE booking_reschedules SET status = 'approved', decided_by = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?", [ownerId, r.id]);
    await audit(conn, ownerId, 'booking_reschedule_approve', 'booking', Number(r.booking_id), { to: r.new_starts_at });
    await notify(conn, Number(r.renter_id), {
      kind: 'booking_reschedule_approved',
      title: 'Your booking was moved',
      body: `"${r.space_name}" approved your new time: ${when(r.new_starts_at)}.`,
      link: `/bookings/${r.public_id}`,
    });
  });
}

/** Owner declines: the booking keeps its old time. */
export async function declineReschedule(ownerId: number, requestId: number, reason?: string): Promise<void> {
  await withTransaction(async (conn) => {
    const r = await lockRequestForOwner(conn, ownerId, requestId);
    await closeRequest(conn, r, 'declined', ownerId, reason);
    await audit(conn, ownerId, 'booking_reschedule_decline', 'booking', Number(r.booking_id), reason ? { reason } : undefined);
    await notify(conn, Number(r.renter_id), {
      kind: 'booking_reschedule_declined',
      title: 'Reschedule not possible',
      body: `"${r.space_name}" could not move your booking${reason ? `: ${reason}` : '.'} It stays on ${when(r.old_starts_at)}.`,
      link: `/bookings/${r.public_id}`,
    });
  });
}

/** Customer withdraws their pending request. */
export async function cancelRescheduleRequest(publicId: string, renterId: number): Promise<void> {
  await withTransaction(async (conn) => {
    const b = await lockBooking(conn, publicId, renterId);
    const r = await pendingOf(conn, Number(b.id));
    if (!r) throw new HttpError(409, 'There is no reschedule request to cancel.', 'not_pending');
    await closeRequest(conn, r, 'cancelled', renterId);
    await audit(conn, renterId, 'booking_reschedule_cancel', 'booking', Number(b.id));
  });
}

/** Job (every 5 minutes): unanswered requests past their time are declined; the booking keeps its time. */
export async function expireRescheduleRequests(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>("SELECT id FROM booking_reschedules WHERE status = 'pending' AND respond_by <= UTC_TIMESTAMP() LIMIT 200");
  let n = 0;
  for (const row of due) {
    await withTransaction(async (conn) => {
      const [[r]] = await conn.query<RowDataPacket[]>(
        `SELECT r.*, b.public_id, b.renter_id, b.status AS booking_status, s.name AS space_name FROM booking_reschedules r
           JOIN bookings b ON b.id = r.booking_id JOIN spaces s ON s.id = b.space_id WHERE r.id = ? FOR UPDATE`,
        [row.id],
      );
      if (!r || r.status !== 'pending') return;
      // The booking was cancelled meanwhile: just close the request (its slots are already gone), no message.
      if (r.booking_status !== 'confirmed') {
        await closeRequest(conn, r, 'cancelled', null);
        return;
      }
      await closeRequest(conn, r, 'expired', null);
      await audit(conn, null, 'booking_reschedule_expire', 'booking', Number(r.booking_id));
      await notify(conn, Number(r.renter_id), {
        kind: 'booking_reschedule_declined',
        title: 'Reschedule not possible',
        body: `"${r.space_name}" did not answer in time, so your booking stays on ${when(r.old_starts_at)}.`,
        link: `/bookings/${r.public_id}`,
      });
      n += 1;
    });
  }
  return n;
}
