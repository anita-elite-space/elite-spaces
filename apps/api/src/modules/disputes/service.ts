// "Space not ready / not clean" disputes (decisions 2026-12-12):
// - The customer reports from 15 min before to 30 min after the start of a confirmed booking, with 1-3 photos.
// - The owner can reply once (text, optional photos). Owners never see amounts or contact details.
// - An admin (payments.manage) decides: uphold = booking cancelled, full refund, owner gets nothing and pays
//   Razorpay's fee; partial = part refunded, owner paid on the rest; reject = booking stands.
// - Open disputes hold the booking out of payouts. 3 upheld/partial disputes in 90 days suspend the space.
// - Photos are re-encoded (location data removed), stored privately and shown only to the customer, the owner
//   of the space and admins with payments.manage. Notes and files are removed when the author deletes their account.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  COMMISSION_PERCENT,
  DISPUTE_ISSUE_LABELS,
  DISPUTE_STRIKE_DAYS,
  DISPUTE_STRIKE_LIMIT,
  DISPUTE_WINDOW_AFTER_MINUTES,
  DISPUTE_WINDOW_BEFORE_MINUTES,
  MAX_DISPUTE_PHOTOS,
  MIN_DISPUTE_PHOTOS,
  type AdminBookingDispute,
  type BookingDispute,
  type DisputeIssue,
  type DisputeStatus,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import type { AuthUser } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { commissionPaise as commissionOf, formatPaise } from '../../utils/money';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { findSensitiveInfo, SENSITIVE_MESSAGE } from '../../utils/sensitiveInfo';
import { cleanImage, detectType, isImage } from '../../utils/uploads';
import { bookingCode } from '../bookings/service';
import { notify, notifyAdmins } from '../notifications/service';
import { addReviewEntry } from '../owner/service';
import { disputeRefund } from '../payments/service';

type Db = PoolConnection | typeof pool;

const notFound = () => new HttpError(404, 'Report not found', 'dispute_not_found');

function assertText(text: string | undefined) {
  if (text && findSensitiveInfo(text)) throw new HttpError(400, SENSITIVE_MESSAGE, 'sensitive_info');
}

/** Re-encodes and stores evidence photos; returns their storage keys (removed again if a later step fails). */
async function storePhotos(filePaths: string[]): Promise<{ key: string; size: number }[]> {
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
        const key = `disputes/${crypto.randomUUID()}.jpg`;
        await storage.putFile(key, clean, 'image/jpeg');
        stored.push({ key, size: (await fsp.stat(clean)).size });
      } finally {
        await fsp.rm(clean, { force: true });
      }
    }
    return stored;
  } catch (err) {
    await removeFiles(stored.map((s) => s.key));
    throw err;
  }
}

const removeFiles = (keys: string[]) => Promise.all(keys.map((k) => storage.remove(k).catch(() => {})));

// ---------------------------------------------------------------- reading

const SELECT = `
  SELECT d.*, b.public_id, b.starts_at, b.ends_at, b.amount_paise, b.space_id, s.name AS space_name, s.owner_id,
         u.name AS renter_name, u.deleted_at AS renter_deleted, RIGHT(u.phone, 4) AS renter_last4, o.name AS owner_name
    FROM booking_disputes d
    JOIN bookings b ON b.id = d.booking_id
    JOIN spaces s ON s.id = b.space_id
    JOIN users u ON u.id = d.renter_id
    JOIN users o ON o.id = s.owner_id`;

async function filesOf(db: Db, disputeId: number) {
  const [rows] = await db.query<RowDataPacket[]>('SELECT id, uploaded_by FROM booking_dispute_files WHERE dispute_id = ? ORDER BY id', [disputeId]);
  return rows.map((r) => ({ id: Number(r.id), by: r.uploaded_by as 'customer' | 'owner' }));
}

async function toView(r: RowDataPacket, forOwner: boolean): Promise<BookingDispute> {
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    id: Number(r.id),
    bookingId: r.public_id,
    bookingCode: bookingCode(r.public_id),
    spaceId: Number(r.space_id),
    spaceName: r.space_name,
    startsAt: (r.starts_at as Date).toISOString(),
    endsAt: (r.ends_at as Date).toISOString(),
    issue: r.issue,
    note: r.note ?? null,
    ownerReply: r.owner_reply ?? null,
    ownerRepliedAt: iso(r.owner_replied_at),
    status: r.status,
    decisionNote: r.decision_note ?? null,
    decidedAt: iso(r.decided_at),
    createdAt: (r.created_at as Date).toISOString(),
    customerFirstName: r.renter_deleted ? null : (String(r.renter_name ?? '').trim().split(/\s+/)[0] || null),
    files: await filesOf(pool, Number(r.id)),
    // Owners never see money (studio owner rule 2).
    ...(forOwner ? {} : { refundPaise: r.refund_paise === null ? null : Number(r.refund_paise), amountPaise: Number(r.amount_paise) }),
  };
}

async function strikes(db: Db, spaceId: number): Promise<number> {
  const [[row]] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM booking_disputes d JOIN bookings b ON b.id = d.booking_id
      WHERE b.space_id = ? AND d.status IN ('upheld', 'partial') AND d.decided_at > UTC_TIMESTAMP() - INTERVAL ? DAY`,
    [spaceId, DISPUTE_STRIKE_DAYS],
  );
  return Number(row.n);
}

async function toAdmin(r: RowDataPacket): Promise<AdminBookingDispute> {
  return {
    ...(await toView(r, false)),
    customer: { name: r.renter_name ?? null, phoneLast4: r.renter_last4 },
    owner: { id: Number(r.owner_id), name: r.owner_name ?? null },
    strikes: await strikes(pool, Number(r.space_id)),
  };
}

/** One report, for the customer who made it, the owner of the space, or an admin with payments.manage. */
export async function getDispute(user: AuthUser, id: number, isPaymentsAdmin: boolean): Promise<BookingDispute | AdminBookingDispute> {
  const [rows] = await pool.query<RowDataPacket[]>(`${SELECT} WHERE d.id = ?`, [id]);
  const r = rows[0];
  if (!r) throw notFound();
  if (user.role === 'admin' && isPaymentsAdmin) return toAdmin(r);
  if (Number(r.renter_id) === user.id) return toView(r, false);
  if (Number(r.owner_id) === user.id) return toView(r, true);
  throw notFound(); // someone else's report looks missing
}

export async function adminList(status?: DisputeStatus): Promise<AdminBookingDispute[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${SELECT} ${status ? 'WHERE d.status = ?' : ''} ORDER BY d.status = 'open' DESC, d.created_at DESC LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map(toAdmin));
}

export async function openCount(): Promise<number> {
  const [[row]] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM booking_disputes WHERE status = 'open'");
  return Number(row.n);
}

/** A photo of a report, for the same people who may see the report. */
export async function disputeFile(user: AuthUser, isPaymentsAdmin: boolean, disputeId: number, fileId: number): Promise<StoredFileInfo> {
  await getDispute(user, disputeId, isPaymentsAdmin);
  const [rows] = await pool.query<RowDataPacket[]>('SELECT storage_key, size_bytes FROM booking_dispute_files WHERE id = ? AND dispute_id = ?', [fileId, disputeId]);
  if (!rows[0]) throw new HttpError(404, 'Photo not found', 'photo_not_found');
  return { key: rows[0].storage_key, mimeType: 'image/jpeg', sizeBytes: Number(rows[0].size_bytes) };
}

// ---------------------------------------------------------------- customer reports

/** Whether a confirmed booking is inside the reporting window right now. */
export function inReportWindow(startsAt: Date, now = Date.now()): boolean {
  return now >= startsAt.getTime() - DISPUTE_WINDOW_BEFORE_MINUTES * 60_000 && now <= startsAt.getTime() + DISPUTE_WINDOW_AFTER_MINUTES * 60_000;
}

export async function report(userId: number, publicId: string, body: { issue: DisputeIssue; note?: string }, filePaths: string[]): Promise<number> {
  assertText(body.note);
  if (filePaths.length < MIN_DISPUTE_PHOTOS) throw new HttpError(400, 'Please add at least one photo of the problem.', 'photos_required');
  if (filePaths.length > MAX_DISPUTE_PHOTOS) throw new HttpError(400, `Add up to ${MAX_DISPUTE_PHOTOS} photos.`, 'too_many_photos');
  // Check before the (slower) photo processing, then again inside the transaction.
  const check = async (db: Db, lock: boolean) => {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT b.id, b.renter_id, b.status, b.starts_at, b.space_id, (SELECT COUNT(*) FROM booking_disputes d WHERE d.booking_id = b.id) AS disputes
         FROM bookings b WHERE b.public_id = ?${lock ? ' FOR UPDATE' : ''}`,
      [publicId],
    );
    const b = rows[0];
    if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (Number(b.disputes) > 0) throw new HttpError(409, 'You have already reported a problem with this booking.', 'already_reported');
    if (b.status !== 'confirmed' && b.status !== 'completed') throw new HttpError(409, 'Only confirmed bookings can be reported.', 'not_confirmed');
    if (!inReportWindow(b.starts_at as Date)) {
      throw new HttpError(409, `Problems can be reported from ${DISPUTE_WINDOW_BEFORE_MINUTES} minutes before to ${DISPUTE_WINDOW_AFTER_MINUTES} minutes after the start. Please chat with us in Help & support.`, 'outside_report_window');
    }
    return b;
  };
  await check(pool, false);
  const photos = await storePhotos(filePaths);
  try {
    return await withTransaction(async (conn) => {
      const b = await check(conn, true);
      const [res] = await conn.execute<import('mysql2/promise').ResultSetHeader>(
        'INSERT INTO booking_disputes (booking_id, renter_id, issue, note) VALUES (?, ?, ?, ?)',
        [b.id, userId, body.issue, body.note ?? null],
      );
      const id = res.insertId;
      await conn.query('INSERT INTO booking_dispute_files (dispute_id, uploaded_by, storage_key, size_bytes) VALUES ?', [
        photos.map((p) => [id, 'customer', p.key, p.size]),
      ]);
      await audit(conn, userId, 'dispute_open', 'booking', Number(b.id), { dispute: id, issue: body.issue });
      await notifyDispute(conn, id, 'opened');
      return id;
    });
  } catch (err) {
    await removeFiles(photos.map((p) => p.key));
    throw err;
  }
}

// ---------------------------------------------------------------- owner reply

export async function ownerReply(ownerId: number, id: number, text: string, filePaths: string[]): Promise<void> {
  assertText(text);
  if (filePaths.length > MAX_DISPUTE_PHOTOS) throw new HttpError(400, `Add up to ${MAX_DISPUTE_PHOTOS} photos.`, 'too_many_photos');
  const lockMine = async (conn: Db, lock: boolean) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT d.id, d.status, d.owner_reply, d.booking_id FROM booking_disputes d JOIN bookings b ON b.id = d.booking_id
         JOIN spaces s ON s.id = b.space_id WHERE d.id = ? AND s.owner_id = ?${lock ? ' FOR UPDATE' : ''}`,
      [id, ownerId],
    );
    const d = rows[0];
    if (!d) throw notFound();
    if (d.status !== 'open') throw new HttpError(409, 'Our team has already decided on this report.', 'dispute_closed');
    if (d.owner_reply) throw new HttpError(409, 'You have already replied to this report.', 'already_replied');
    return d;
  };
  await lockMine(pool, false);
  const photos = await storePhotos(filePaths);
  try {
    await withTransaction(async (conn) => {
      const d = await lockMine(conn, true);
      await conn.execute('UPDATE booking_disputes SET owner_reply = ?, owner_replied_at = UTC_TIMESTAMP() WHERE id = ?', [text, id]);
      if (photos.length) {
        await conn.query('INSERT INTO booking_dispute_files (dispute_id, uploaded_by, storage_key, size_bytes) VALUES ?', [
          photos.map((p) => [id, 'owner', p.key, p.size]),
        ]);
      }
      await audit(conn, ownerId, 'dispute_reply', 'booking', Number(d.booking_id), { dispute: id });
      await notifyDispute(conn, id, 'replied');
    });
  } catch (err) {
    await removeFiles(photos.map((p) => p.key));
    throw err;
  }
}

// ---------------------------------------------------------------- admin decision

export type DisputeDecision = { decision: 'uphold' | 'partial' | 'reject'; refundPaise?: number; note: string };

export async function decide(adminId: number, id: number, body: DisputeDecision): Promise<AdminBookingDispute> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT d.id, d.status, d.booking_id, b.amount_paise, b.status AS booking_status, b.space_id
         FROM booking_disputes d JOIN bookings b ON b.id = d.booking_id WHERE d.id = ? FOR UPDATE`,
      [id],
    );
    const d = rows[0];
    if (!d) throw notFound();
    if (d.status !== 'open') throw new HttpError(409, 'This report has already been decided.', 'dispute_closed');
    await conn.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [d.booking_id]);
    const amount = Number(d.amount_paise);
    let refund: number | null = null;
    let status: DisputeStatus;

    if (body.decision === 'uphold') {
      // Full refund; the booking is cancelled so it never reaches a payout; Razorpay's fee is charged to the owner.
      await conn.execute(
        "UPDATE bookings SET status = 'cancelled', cancelled_by = 'admin', cancel_reason = ?, owner_respond_by = NULL WHERE id = ?",
        [`Space not ready: report upheld. ${body.note}`.slice(0, 255), d.booking_id],
      );
      await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [d.booking_id]);
      refund = await disputeRefund(conn, Number(d.booking_id), adminId, `Space not ready: ${body.note}`);
      status = 'upheld';
    } else if (body.decision === 'partial') {
      const part = body.refundPaise ?? 0;
      if (part <= 0 || part >= amount) throw new HttpError(400, `The partial refund must be more than ₹0 and less than ${formatPaise(amount)}.`, 'bad_refund');
      refund = await disputeRefund(conn, Number(d.booking_id), adminId, `Space partly not ready: ${body.note}`, part);
      // The owner is paid on what the customer kept paying; our commission follows the same amount.
      await conn.execute('UPDATE bookings SET commission_paise = ? WHERE id = ?', [commissionOf(amount - part, COMMISSION_PERCENT), d.booking_id]);
      status = 'partial';
    } else {
      status = 'rejected';
    }

    await conn.execute(
      'UPDATE booking_disputes SET status = ?, refund_paise = ?, decision_note = ?, decided_by = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?',
      [status, refund, body.note, adminId, id],
    );
    await audit(conn, adminId, `dispute_${body.decision}`, 'booking', Number(d.booking_id), { dispute: id, refundPaise: refund, note: body.note });
    await notifyDispute(conn, id, 'decided');
    if (status !== 'rejected') await maybeSuspend(conn, Number(d.space_id), adminId);
  });
  const [rows] = await pool.query<RowDataPacket[]>(`${SELECT} WHERE d.id = ?`, [id]);
  return toAdmin(rows[0]);
}

/** 3 upheld/partial reports in 90 days: a live space is suspended for review. */
async function maybeSuspend(conn: PoolConnection, spaceId: number, adminId: number): Promise<void> {
  if ((await strikes(conn, spaceId)) < DISPUTE_STRIKE_LIMIT) return;
  const [[s]] = await conn.query<RowDataPacket[]>('SELECT status, owner_id, name FROM spaces WHERE id = ? FOR UPDATE', [spaceId]);
  if (!s || s.status !== 'verified') return;
  const note = `${DISPUTE_STRIKE_LIMIT} customer reports of the space not being ready were upheld in ${DISPUTE_STRIKE_DAYS} days.`;
  await conn.execute("UPDATE spaces SET status = 'suspended', review_note = ? WHERE id = ?", [note, spaceId]);
  await addReviewEntry(conn, { spaceId, authorId: null, role: 'system', kind: 'suspended', text: note });
  await audit(conn, adminId, 'space_auto_suspend', 'space', spaceId, { reason: note });
  await notify(conn, Number(s.owner_id), {
    kind: 'space_suspended',
    title: 'Your space is paused',
    body: `"${s.name}" is hidden from customers: ${note} Please chat with us in Help & support.`,
    link: `/owner/studios/${spaceId}#review-history`,
  });
}

// ---------------------------------------------------------------- notifications

async function notifyDispute(conn: PoolConnection, id: number, event: 'opened' | 'replied' | 'decided'): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(`${SELECT} WHERE d.id = ?`, [id]);
  const r = rows[0];
  if (!r) return;
  const code = bookingCode(r.public_id);
  const issue = DISPUTE_ISSUE_LABELS[r.issue as DisputeIssue].toLowerCase();
  const ownerLink = `/owner/disputes/${id}`;
  if (event === 'opened') {
    await notify(conn, Number(r.owner_id), {
      kind: 'dispute_opened',
      title: 'A customer reported a problem',
      body: `Booking ${code} at "${r.space_name}": ${issue}. Please reply with your side; our team decides soon.`,
      link: ownerLink,
    });
    await notifyAdmins(conn, 'payments.manage', {
      kind: 'dispute_opened',
      title: 'New report: space not ready',
      body: `Booking ${code} at "${r.space_name}": ${issue}.`,
      link: `/admin/disputes/${id}`,
    });
  } else if (event === 'replied') {
    await notifyAdmins(conn, 'payments.manage', {
      kind: 'dispute_replied',
      title: 'Owner replied to a report',
      body: `Booking ${code} at "${r.space_name}".`,
      link: `/admin/disputes/${id}`,
    });
  } else {
    const outcome: Record<string, { owner: string; customer: string }> = {
      upheld: { owner: 'Report upheld: the booking was refunded in full and you get no payment for it.', customer: 'We agree the space was not ready. Your full refund is on its way.' },
      partial: { owner: 'Report partly upheld: part of the booking was refunded; you are paid on the rest.', customer: `We agree part of your time was affected. A refund of ${formatPaise(Number(r.refund_paise ?? 0))} is on its way.` },
      rejected: { owner: 'Report not upheld: the booking stands and you are paid as normal.', customer: 'After checking the photos and the space\'s reply, we could not uphold your report.' },
    };
    const o = outcome[r.status];
    await notify(conn, Number(r.owner_id), { kind: 'dispute_decided', title: `Report on ${code} decided`, body: `${o.owner}${r.decision_note ? ` Note: ${r.decision_note}` : ''}`, link: ownerLink });
    await notify(conn, Number(r.renter_id), { kind: 'dispute_decided', title: `Your report on ${code}`, body: `${o.customer}${r.decision_note ? ` Note: ${r.decision_note}` : ''}`, link: `/bookings/${r.public_id}` });
  }
}

// ---------------------------------------------------------------- account deletion

/** Removes the person's own report notes, replies and photos (the decision record stays). */
export async function purgeUserDisputes(conn: PoolConnection, userId: number): Promise<string[]> {
  const [mine] = await conn.query<RowDataPacket[]>(
    `SELECT f.id, f.storage_key FROM booking_dispute_files f JOIN booking_disputes d ON d.id = f.dispute_id
       JOIN bookings b ON b.id = d.booking_id JOIN spaces s ON s.id = b.space_id
      WHERE (f.uploaded_by = 'customer' AND d.renter_id = ?) OR (f.uploaded_by = 'owner' AND s.owner_id = ?)`,
    [userId, userId],
  );
  if (mine.length) await conn.query('DELETE FROM booking_dispute_files WHERE id IN (?)', [mine.map((f) => f.id)]);
  await conn.execute('UPDATE booking_disputes SET note = NULL WHERE renter_id = ?', [userId]);
  await conn.execute(
    `UPDATE booking_disputes d JOIN bookings b ON b.id = d.booking_id JOIN spaces s ON s.id = b.space_id
        SET d.owner_reply = NULL WHERE s.owner_id = ?`,
    [userId],
  );
  return mine.map((f) => String(f.storage_key));
}
