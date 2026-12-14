// In-app notifications (the bell on the website).
// - Written inside the caller's transaction, so a notification exists only if the event really happened.
// - Owner notifications carry the customer's first name and the booking code only: never amounts, prices or contact details.
// - Each row keeps its title and text in payload, so the same events can later also be sent by SMS/push.
// - Rows are deleted with the account (users/purgeOne).
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { AdminPermission, AppNotification } from '@elite/shared';
import { pool } from '../../config/db';
import { bookingCode } from '../bookings/service';
import { formatPaise } from '../../utils/money';
import { IST } from '../../utils/time';

const PAGE = 50;

export interface Notice {
  kind: string;
  title: string;
  body: string;
  link: string | null;
}

type Db = PoolConnection | typeof pool;

/**
 * Adds a notification for one user. Deleted or deleting accounts get nothing.
 * With `collapse`, nothing is added while an unread notification with the same kind and link is waiting
 * (so ten chat replies show as one bell item).
 */
export async function notify(db: Db, userId: number, n: Notice, opts: { collapse?: boolean } = {}): Promise<void> {
  const [users] = await db.query<RowDataPacket[]>(
    'SELECT 1 FROM users WHERE id = ? AND deleted_at IS NULL AND deletion_requested_at IS NULL',
    [userId],
  );
  if (!users[0]) return;
  if (opts.collapse) {
    const [waiting] = await db.query<RowDataPacket[]>(
      "SELECT 1 FROM notifications WHERE user_id = ? AND channel = 'in_app' AND template = ? AND link <=> ? AND read_at IS NULL LIMIT 1",
      [userId, n.kind, n.link],
    );
    if (waiting[0]) return;
  }
  await db.execute(
    "INSERT INTO notifications (user_id, channel, template, payload, link, status, sent_at) VALUES (?, 'in_app', ?, ?, ?, 'sent', UTC_TIMESTAMP())",
    [userId, n.kind, JSON.stringify({ title: n.title, body: n.body }), n.link],
  );
}

/** Notifies every active admin who holds the permission. */
export async function notifyAdmins(db: Db, permission: AdminPermission, n: Notice, opts: { collapse?: boolean } = {}): Promise<void> {
  const [admins] = await db.query<RowDataPacket[]>(
    `SELECT DISTINCT u.id FROM admin_effective_permissions p JOIN users u ON u.id = p.user_id
      WHERE p.permission = ? AND u.role = 'admin' AND u.is_active = 1 AND u.deleted_at IS NULL`,
    [permission],
  );
  for (const a of admins) await notify(db, Number(a.id), n, opts);
}

// ---------------------------------------------------------------- reading

function toNotification(r: RowDataPacket): AppNotification {
  const payload = (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload) ?? {};
  return {
    id: Number(r.id),
    kind: r.template,
    title: String(payload.title ?? ''),
    body: String(payload.body ?? ''),
    link: r.link ?? null,
    read: r.read_at !== null,
    createdAt: (r.created_at as Date).toISOString(),
  };
}

export async function listMine(userId: number): Promise<AppNotification[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, template, payload, link, read_at, created_at FROM notifications
      WHERE user_id = ? AND channel = 'in_app' ORDER BY id DESC LIMIT ${PAGE}`,
    [userId],
  );
  return rows.map(toNotification);
}

export async function unreadCount(userId: number): Promise<number> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND channel = 'in_app' AND read_at IS NULL",
    [userId],
  );
  return Number(row.n);
}

/** Marks all of my notifications read (opening the Notifications page). */
export async function markAllRead(userId: number): Promise<void> {
  await pool.execute(
    "UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND channel = 'in_app' AND read_at IS NULL",
    [userId],
  );
}

// ---------------------------------------------------------------- booking events

const when = (d: Date) =>
  d.toLocaleString('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

export type BookingEvent =
  | 'request' // paid, waiting for the owner (owner)
  | 'instant' // paid and confirmed at once (owner)
  | 'approved' // owner approved a request (customer)
  | 'declined' // owner declined a request (customer)
  | 'auto_declined' // nobody answered in time (owner + customer)
  | 'customer_cancelled' // the customer cancelled a paid booking (owner)
  | 'team_cancelled' // our team cancelled (owner + customer)
  | 'refunded'; // refund sent to the customer (customer)

/** Sends the notifications for a booking event. Runs in the caller's transaction. */
export async function notifyBooking(conn: PoolConnection, bookingId: number, event: BookingEvent): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT b.public_id, b.renter_id, b.starts_at, b.owner_respond_by, s.name AS space_name, s.owner_id,
            u.name AS renter_name, u.deleted_at AS renter_deleted,
            (SELECT r.amount_paise FROM refunds r WHERE r.booking_id = b.id ORDER BY r.id DESC LIMIT 1) AS refund_paise
       FROM bookings b JOIN spaces s ON s.id = b.space_id JOIN users u ON u.id = b.renter_id WHERE b.id = ?`,
    [bookingId],
  );
  const b = rows[0];
  if (!b) return;
  const code = bookingCode(b.public_id);
  const first = (!b.renter_deleted && String(b.renter_name ?? '').trim().split(/\s+/)[0]) || 'A customer';
  const slot = when(b.starts_at as Date);
  const owner = Number(b.owner_id);
  const renter = Number(b.renter_id);
  const ownerLink = (tab: string) => `/owner/bookings?tab=${tab}`;
  const myBooking = `/bookings/${b.public_id}`;

  switch (event) {
    case 'request':
      await notify(conn, owner, {
        kind: 'booking_request',
        title: `New booking request: ${b.space_name}`,
        body: `${first} (${code}) wants ${slot}.${b.owner_respond_by ? ` Please answer by ${when(b.owner_respond_by as Date)}.` : ''}`,
        link: ownerLink('requests'),
      });
      return;
    case 'instant':
      await notify(conn, owner, {
        kind: 'booking_new',
        title: `New booking: ${b.space_name}`,
        body: `${first} (${code}) booked ${slot}.`,
        link: ownerLink('upcoming'),
      });
      return;
    case 'approved':
      await notify(conn, renter, {
        kind: 'booking_approved',
        title: 'Your booking is confirmed',
        body: `${b.space_name} accepted your booking ${code} for ${slot}.`,
        link: myBooking,
      });
      return;
    case 'declined':
    case 'auto_declined':
      await notify(conn, renter, {
        kind: 'booking_declined',
        title: 'The space could not take your booking',
        body: `${b.space_name} is not available for ${code} (${slot}). Your full refund is on its way.`,
        link: myBooking,
      });
      if (event === 'auto_declined') {
        await notify(conn, owner, {
          kind: 'booking_auto_declined',
          title: '⌛ A request was declined automatically',
          body: `Nobody answered ${first}'s request ${code} for ${slot} in time, so it was declined and the time is free again.`,
          link: ownerLink('cancelled'),
        });
      }
      return;
    case 'customer_cancelled':
      await notify(conn, owner, {
        kind: 'booking_cancelled',
        title: `Booking cancelled: ${b.space_name}`,
        body: `${first} cancelled ${code} for ${slot}. The time is free again.`,
        link: ownerLink('cancelled'),
      });
      return;
    case 'team_cancelled':
      await notify(conn, owner, {
        kind: 'booking_cancelled',
        title: `Booking cancelled: ${b.space_name}`,
        body: `Our team cancelled ${code} (${first}) for ${slot}. The time is free again.`,
        link: ownerLink('cancelled'),
      });
      await notify(conn, renter, {
        kind: 'booking_cancelled',
        title: 'Your booking was cancelled',
        body: `Our team cancelled ${code} at ${b.space_name} (${slot}). Any refund due is on its way.`,
        link: myBooking,
      });
      return;
    case 'refunded':
      await notify(conn, renter, {
        kind: 'refund_sent',
        title: 'Refund sent',
        body: `${b.refund_paise ? `${formatPaise(Number(b.refund_paise))} for` : 'The refund for'} ${code} has been sent. Banks usually take 5-7 working days.`,
        link: myBooking,
      });
      return;
  }
}

// ---------------------------------------------------------------- studio review events

export type SpaceEvent = 'submitted' | 'resubmitted' | 'owner_note' | 'close_requested' | 'close_approved' | 'close_declined' | 'closed' | 'verify' | 'publish' | 'reject' | 'suspend' | 'unsuspend'
  | 'bg_approved' | 'return_to_bg';

/** Studio review notifications: owners raise a review request (admins are told), admins answer it (the owner is told). */
export async function notifySpace(conn: PoolConnection, spaceId: number, event: SpaceEvent, note?: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT s.id, s.name, s.owner_id, u.name AS owner_name FROM spaces s JOIN users u ON u.id = s.owner_id WHERE s.id = ?',
    [spaceId],
  );
  const s = rows[0];
  if (!s) return;
  const ownerLink = `/owner/studios/${s.id}`;
  switch (event) {
    case 'submitted':
    case 'resubmitted':
      // First the BG team (background verification) checks it.
      await notifyAdmins(conn, 'properties.verify', {
        kind: 'space_submitted',
        title: event === 'resubmitted' ? 'Space re-sent for BG verification' : 'Space waiting for BG verification',
        body: `${s.owner_name ?? 'An owner'} ${event === 'resubmitted' ? 're-sent' : 'sent'} "${s.name}" for review.${note ? ` Their note: "${note.slice(0, 200)}"` : ''} Please check the documents and every detail, then send it for final approval or back to the owner.`,
        link: `/admin/properties/${s.id}`,
      });
      return;
    case 'bg_approved':
      await notifyAdmins(conn, 'studios.review', {
        kind: 'space_bg_approved',
        title: 'Space ready for final approval',
        body: `The BG team checked "${s.name}" and sent it for final approval.${note ? ` Their note: "${note.slice(0, 200)}"` : ''} Please approve and publish it, or send it back.`,
        link: `/admin/studios/${s.id}`,
      });
      return;
    case 'return_to_bg':
      await notifyAdmins(conn, 'properties.verify', {
        kind: 'space_returned_to_bg',
        title: 'Space returned for another check',
        body: `The final approver returned "${s.name}" to the BG team${note ? `: ${note.slice(0, 300)}` : '.'}`,
        link: `/admin/properties/${s.id}`,
      });
      return;
    case 'close_requested':
      await notifyAdmins(conn, 'studios.manage', {
        kind: 'space_close_requested',
        title: 'Owner wants to close a space',
        body: `${s.owner_name ?? 'An owner'} asked to close "${s.name}".${note ? ` Their note: "${note.slice(0, 200)}"` : ''} It is hidden from search; please approve or decline.`,
        link: `/admin/studios/${s.id}#closing`,
      });
      return;
    case 'close_approved':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_close_approved',
        title: 'Closure approved',
        body: `"${s.name}" takes no new bookings. It closes for good after its last ${note === '1' ? 'upcoming booking' : `${note} upcoming bookings`}.`,
        link: ownerLink,
      });
      return;
    case 'close_declined':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_close_declined',
        title: 'Closure not approved yet',
        body: `Our team could not close "${s.name}"${note ? `: ${note}` : '.'} Please chat with us in Help & support.`,
        link: `${ownerLink}#review-history`,
      });
      return;
    case 'closed':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_closed',
        title: 'Space closed: your closing statement is ready',
        body: `"${s.name}" is now closed for good. Your closing statement shows your dates with Elite Spaces and your earnings month by month. Past bookings, payouts and reviews stay in your dashboard.`,
        link: `/owner/close/${s.id}/statement`,
      });
      return;
    case 'owner_note':
      await notifyAdmins(conn, 'studios.review', {
        kind: 'space_owner_note',
        title: 'New note from a space owner',
        body: `${s.owner_name ?? 'An owner'} wrote about "${s.name}": "${(note ?? '').slice(0, 200)}"`,
        link: `/admin/studios/${s.id}#review-history`,
      }, { collapse: true });
      return;
    case 'verify':
    case 'publish':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_approved',
        title: 'Your space is live',
        body: `"${s.name}" was approved and customers can now find and book it.`,
        link: ownerLink,
      });
      return;
    case 'reject':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_sent_back',
        title: 'Your space needs a few changes',
        body: `Our team sent "${s.name}" back${note ? `: ${note}` : '.'} Make the changes and send it for review again.`,
        link: `${ownerLink}#review-history`,
      });
      return;
    case 'suspend':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_suspended',
        title: 'Your space is paused',
        body: `"${s.name}" is hidden from customers for now${note ? `: ${note}` : '.'} Please chat with us in Help & support.`,
        link: ownerLink,
      });
      return;
    case 'unsuspend':
      await notify(conn, Number(s.owner_id), {
        kind: 'space_approved',
        title: 'Your space is live again',
        body: `"${s.name}" is visible to customers again.`,
        link: ownerLink,
      });
      return;
  }
}
