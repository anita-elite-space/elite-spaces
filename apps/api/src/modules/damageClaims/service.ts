// Damage claims (decisions 2026-12-12). Owners and customers never deal with each other: everything goes through
// Elite Spaces.
// - Owner reports to our team only, within 24 h of the booking end: what happened, Rs 100 - 25,000, 1-5 photos, bill.
// - Our team (payments.manage) screens it: rejects, or forwards to the customer ONLY the photos it ticks and ITS OWN
//   message. The owner's text never reaches the customer.
// - The customer accepts or disputes within 48 h, to our team only (the owner never sees the reply).
// - Our team decides: not liable, or liable for up to the claim -> Razorpay payment link; no new bookings until paid.
// - Paid compensation reaches the owner in the weekly payout ("damage compensation").
// - Texts with phone numbers, emails, links or social handles are refused (contact filter); OTPs/cards too.
// - 2 liable claims in 90 days flag the customer; 3 rejected claims in 90 days flag the owner.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  CHECKIN_WINDOW_AFTER_MINUTES,
  DAMAGE_CUSTOMER_FLAG_LIMIT,
  DAMAGE_FLAG_DAYS,
  DAMAGE_OWNER_FLAG_LIMIT,
  DAMAGE_REPLY_HOURS,
  DAMAGE_REPORT_HOURS,
  DISPUTE_WINDOW_BEFORE_MINUTES,
  MAX_CHECKIN_PHOTOS,
  MAX_DAMAGE_CLAIM_PAISE,
  MAX_DAMAGE_PHOTOS,
  MIN_DAMAGE_CLAIM_PAISE,
  type AdminDamageClaim,
  type CustomerDamageClaim,
  type DamageStatus,
  type OwnerDamageClaim,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { gateway, signWebhook, type FakeGateway } from '../../integrations/razorpay';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findContactInfo } from '../../utils/contactFilter';
import { formatPaise } from '../../utils/money';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { findSensitiveInfo, SENSITIVE_MESSAGE } from '../../utils/sensitiveInfo';
import { cleanImage, detectType, isImage } from '../../utils/uploads';
import { bookingCode } from '../bookings/service';
import { notify, notifyAdmins } from '../notifications/service';
import { feeSplit } from '../../utils/fees';

type Db = PoolConnection | typeof pool;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const notFound = () => new HttpError(404, 'Damage claim not found', 'claim_not_found');

/** No contact details between owners and customers, and never OTPs or card numbers. */
function assertCleanText(text: string | undefined | null) {
  if (!text) return;
  if (findSensitiveInfo(text)) throw new HttpError(400, SENSITIVE_MESSAGE, 'sensitive_info');
  if (findContactInfo(text)) throw new HttpError(400, 'Please remove phone numbers, emails, links or social handles. All contact goes through Elite Spaces.', 'contact_info');
}

async function storeFile(prefix: string, filePath: string, allowPdf: boolean) {
  const type = await detectType(filePath);
  if (!(isImage(type) || (allowPdf && type === 'application/pdf'))) {
    throw new HttpError(400, allowPdf ? 'Use a photo (JPG, PNG, WebP) or a PDF.' : 'Photos must be JPG, PNG or WebP.', 'bad_file_type');
  }
  let source = filePath;
  let mime = 'application/pdf';
  if (isImage(type)) {
    try {
      source = await cleanImage(filePath, 2000); // hidden location data removed
    } catch {
      throw new HttpError(400, 'One of the photos could not be read. Please try another.', 'bad_image');
    }
    mime = 'image/jpeg';
  }
  try {
    const key = `${prefix}/${crypto.randomUUID()}.${mime === 'image/jpeg' ? 'jpg' : 'pdf'}`;
    await storage.putFile(key, source, mime);
    return { key, mime, size: (await fsp.stat(source)).size };
  } finally {
    if (source !== filePath) await fsp.rm(source, { force: true });
  }
}
const removeAll = (keys: string[]) => Promise.all(keys.map((k) => storage.remove(k).catch(() => {})));

// ---------------------------------------------------------------- reading

const SELECT = `
  SELECT c.*, b.public_id, b.starts_at, b.ends_at, s.name AS space_name,
         o.name AS owner_name, RIGHT(o.phone, 4) AS owner_last4, r.name AS renter_name, RIGHT(r.phone, 4) AS renter_last4
    FROM damage_claims c
    JOIN bookings b ON b.id = c.booking_id
    JOIN spaces s ON s.id = b.space_id
    JOIN users o ON o.id = c.owner_id
    JOIN users r ON r.id = c.renter_id`;

async function files(db: Db, claimId: number) {
  const [rows] = await db.query<RowDataPacket[]>('SELECT id, uploaded_by, kind, mime_type, shared_with_customer FROM damage_claim_files WHERE claim_id = ? ORDER BY id', [claimId]);
  return rows;
}

async function toOwner(r: RowDataPacket): Promise<OwnerDamageClaim> {
  const f = await files(pool, Number(r.id));
  return {
    id: Number(r.id),
    bookingCode: bookingCode(r.public_id),
    spaceName: r.space_name,
    startsAt: (r.starts_at as Date).toISOString(),
    endsAt: (r.ends_at as Date).toISOString(),
    description: r.description ?? null,
    amountClaimedPaise: Number(r.amount_claimed_paise),
    status: r.status,
    decidedAmountPaise: r.decided_amount_paise === null ? null : Number(r.decided_amount_paise),
    decisionNote: r.decision_note ?? null,
    createdAt: (r.created_at as Date).toISOString(),
    paidAt: iso(r.paid_at),
    files: f.filter((x) => x.uploaded_by === 'owner').map((x) => ({ id: Number(x.id), kind: x.kind })),
  };
}

async function countWhere(db: Db, sql: string, params: unknown[]): Promise<number> {
  const [[row]] = await db.query<RowDataPacket[]>(sql, params);
  return Number(row.n);
}
const liableClaims = (db: Db, renterId: number) =>
  countWhere(db, "SELECT COUNT(*) AS n FROM damage_claims WHERE renter_id = ? AND status IN ('liable', 'paid') AND decided_at > UTC_TIMESTAMP() - INTERVAL ? DAY", [renterId, DAMAGE_FLAG_DAYS]);
const rejectedClaims = (db: Db, ownerId: number) =>
  countWhere(db, "SELECT COUNT(*) AS n FROM damage_claims WHERE owner_id = ? AND status IN ('rejected', 'not_liable') AND decided_at > UTC_TIMESTAMP() - INTERVAL ? DAY", [ownerId, DAMAGE_FLAG_DAYS]);

async function toAdmin(r: RowDataPacket): Promise<AdminDamageClaim> {
  const f = await files(pool, Number(r.id));
  const [checkin] = await pool.query<RowDataPacket[]>('SELECT id, created_at FROM booking_checkin_files WHERE booking_id = ? ORDER BY id', [r.booking_id]);
  return {
    ...(await toOwner(r)),
    bookingId: r.public_id,
    teamMessage: r.team_message ?? null,
    forwardedAt: iso(r.forwarded_at),
    responseDueAt: iso(r.response_due_at),
    customerResponse: r.customer_response ?? null,
    customerNote: r.customer_note ?? null,
    respondedAt: iso(r.responded_at),
    decidedAt: iso(r.decided_at),
    paymentLinkUrl: r.payment_link_url ?? null,
    owner: { id: Number(r.owner_id), name: r.owner_name ?? null, phoneLast4: r.owner_last4 },
    customer: { id: Number(r.renter_id), name: r.renter_name ?? null, phoneLast4: r.renter_last4, liableClaims90d: await liableClaims(pool, Number(r.renter_id)) },
    ownerRejectedClaims90d: await rejectedClaims(pool, Number(r.owner_id)),
    adminFiles: f.map((x) => ({ id: Number(x.id), by: x.uploaded_by, kind: x.kind, mimeType: x.mime_type, shared: Boolean(x.shared_with_customer) })),
    checkinFiles: checkin.map((c) => ({ id: Number(c.id), createdAt: (c.created_at as Date).toISOString() })),
  };
}

async function toCustomer(r: RowDataPacket): Promise<CustomerDamageClaim> {
  const f = await files(pool, Number(r.id));
  return {
    id: Number(r.id),
    bookingId: r.public_id,
    bookingCode: bookingCode(r.public_id),
    spaceName: r.space_name,
    status: r.status,
    teamMessage: r.team_message ?? null,
    amountClaimedPaise: Number(r.amount_claimed_paise),
    responseDueAt: iso(r.response_due_at),
    response: r.customer_response ?? null,
    note: r.customer_note ?? null,
    decidedAmountPaise: r.decided_amount_paise === null ? null : Number(r.decided_amount_paise),
    decisionNote: r.decision_note ?? null,
    paymentLinkUrl: r.status === 'liable' ? r.payment_link_url ?? null : null,
    paidAt: iso(r.paid_at),
    // Only owner photos our team chose to share, plus the customer's own.
    files: f.filter((x) => x.uploaded_by === 'customer' || x.shared_with_customer).map((x) => ({ id: Number(x.id), by: x.uploaded_by })),
  };
}

const HIDDEN_FROM_CUSTOMER: DamageStatus[] = ['with_team', 'rejected'];

async function claimRow(db: Db, id: number, lock = false): Promise<RowDataPacket> {
  const [rows] = await db.query<RowDataPacket[]>(`${SELECT} WHERE c.id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw notFound();
  return rows[0];
}

export async function ownerList(ownerId: number): Promise<OwnerDamageClaim[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${SELECT} WHERE c.owner_id = ? ORDER BY c.id DESC LIMIT 100`, [ownerId]);
  return Promise.all(rows.map(toOwner));
}
export async function ownerGet(ownerId: number, id: number): Promise<OwnerDamageClaim> {
  const r = await claimRow(pool, id);
  if (Number(r.owner_id) !== ownerId) throw notFound();
  return toOwner(r);
}
export async function customerGet(userId: number, id: number): Promise<CustomerDamageClaim> {
  const r = await claimRow(pool, id);
  if (Number(r.renter_id) !== userId || HIDDEN_FROM_CUSTOMER.includes(r.status)) throw notFound();
  return toCustomer(r);
}
export async function adminList(status?: DamageStatus): Promise<AdminDamageClaim[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${SELECT} ${status ? 'WHERE c.status = ?' : "WHERE c.status IN ('with_team', 'with_customer', 'accepted', 'disputed', 'liable')"} ORDER BY c.id DESC LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map(toAdmin));
}
export async function adminGet(id: number): Promise<AdminDamageClaim> {
  return toAdmin(await claimRow(pool, id));
}
export async function openCount(): Promise<number> {
  return countWhere(pool, "SELECT COUNT(*) AS n FROM damage_claims WHERE status IN ('with_team', 'accepted', 'disputed')", []);
}

/** A claim file: admins any; the owner their own; the customer only shared owner files and their own. */
export async function claimFile(viewer: { id: number; role: string; isPaymentsAdmin: boolean }, claimId: number, fileId: number): Promise<StoredFileInfo> {
  const r = await claimRow(pool, claimId);
  const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM damage_claim_files WHERE id = ? AND claim_id = ?', [fileId, claimId]);
  const f = rows[0];
  if (!f) throw notFound();
  const ok =
    viewer.isPaymentsAdmin ||
    (Number(r.owner_id) === viewer.id && f.uploaded_by === 'owner') ||
    (Number(r.renter_id) === viewer.id && !HIDDEN_FROM_CUSTOMER.includes(r.status) && (f.uploaded_by === 'customer' || f.shared_with_customer));
  if (!ok) throw notFound();
  return { key: f.storage_key, mimeType: f.mime_type, sizeBytes: Number(f.size_bytes) };
}

export async function checkinFile(fileId: number): Promise<StoredFileInfo> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT storage_key, size_bytes FROM booking_checkin_files WHERE id = ?', [fileId]);
  if (!rows[0]) throw notFound();
  return { key: rows[0].storage_key, mimeType: 'image/jpeg', sizeBytes: Number(rows[0].size_bytes) };
}

// ---------------------------------------------------------------- owner reports (to our team only)

/** Whether the owner can still report damage on a booking that ended at endsAt. */
export const inReportWindow = (endsAt: Date, now = Date.now()) => now >= endsAt.getTime() && now <= endsAt.getTime() + DAMAGE_REPORT_HOURS * 3_600_000;

export async function report(ownerId: number, publicId: string, body: { description: string; amountPaise: number }, photoPaths: string[], billPath?: string): Promise<number> {
  assertCleanText(body.description);
  if (body.amountPaise < MIN_DAMAGE_CLAIM_PAISE || body.amountPaise > MAX_DAMAGE_CLAIM_PAISE) {
    throw new HttpError(400, `Claims through Elite Spaces are from ${formatPaise(MIN_DAMAGE_CLAIM_PAISE)} to ${formatPaise(MAX_DAMAGE_CLAIM_PAISE)}. For more, please chat with our team.`, 'bad_amount');
  }
  if (photoPaths.length < 1 || photoPaths.length > MAX_DAMAGE_PHOTOS) throw new HttpError(400, `Add 1 to ${MAX_DAMAGE_PHOTOS} photos of the damage.`, 'photos_required');
  const check = async (db: Db, lock: boolean) => {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT b.id, b.renter_id, b.status, b.ends_at, (SELECT COUNT(*) FROM damage_claims d WHERE d.booking_id = b.id) AS claims
         FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.public_id = ? AND s.owner_id = ?${lock ? ' FOR UPDATE' : ''}`,
      [publicId, ownerId],
    );
    const b = rows[0];
    if (!b) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (Number(b.claims) > 0) throw new HttpError(409, 'You have already reported damage for this booking.', 'already_reported');
    if (b.status !== 'completed' && b.status !== 'confirmed') throw new HttpError(409, 'Damage can be reported only for bookings that took place.', 'not_completed');
    if (!inReportWindow(b.ends_at as Date)) throw new HttpError(409, `Damage must be reported within ${DAMAGE_REPORT_HOURS} hours of the booking ending. Please chat with our team.`, 'outside_report_window');
    return b;
  };
  await check(pool, false);
  const stored: { key: string; mime: string; size: number; kind: 'photo' | 'bill' }[] = [];
  try {
    for (const p of photoPaths) stored.push({ ...(await storeFile('damage', p, false)), kind: 'photo' });
    if (billPath) stored.push({ ...(await storeFile('damage', billPath, true)), kind: 'bill' });
    return await withTransaction(async (conn) => {
      const b = await check(conn, true);
      const [res] = await conn.execute<ResultSetHeader>(
        'INSERT INTO damage_claims (booking_id, owner_id, renter_id, description, amount_claimed_paise) VALUES (?, ?, ?, ?, ?)',
        [b.id, ownerId, b.renter_id, body.description, body.amountPaise],
      );
      await conn.query('INSERT INTO damage_claim_files (claim_id, uploaded_by, kind, storage_key, mime_type, size_bytes) VALUES ?', [
        stored.map((f) => [res.insertId, 'owner', f.kind, f.key, f.mime, f.size]),
      ]);
      await audit(conn, ownerId, 'damage_report', 'booking', Number(b.id), { claim: res.insertId, amountPaise: body.amountPaise });
      await notifyAdmins(conn, 'payments.manage', {
        kind: 'damage_reported',
        title: 'Damage reported by an owner',
        body: `Booking ${bookingCode(publicId)}: ${formatPaise(body.amountPaise)} claimed. Please screen it before anything goes to the customer.`,
        link: `/admin/damage/${res.insertId}`,
      });
      return res.insertId;
    });
  } catch (err) {
    await removeAll(stored.map((f) => f.key));
    throw err;
  }
}

// ---------------------------------------------------------------- our team: screen, forward, reject, decide

export async function forward(adminId: number, id: number, body: { message: string; sharedFileIds: number[] }): Promise<AdminDamageClaim> {
  assertCleanText(body.message);
  await withTransaction(async (conn) => {
    const r = await claimRow(conn, id, true);
    if (r.status !== 'with_team') throw new HttpError(409, 'This claim was already screened.', 'claim_screened');
    if (body.sharedFileIds.length) {
      const [owned] = await conn.query<RowDataPacket[]>("SELECT id FROM damage_claim_files WHERE claim_id = ? AND uploaded_by = 'owner' AND id IN (?)", [id, body.sharedFileIds]);
      if (owned.length !== body.sharedFileIds.length) throw new HttpError(400, 'Choose photos from this claim only.', 'bad_files');
      await conn.query('UPDATE damage_claim_files SET shared_with_customer = 1 WHERE claim_id = ? AND id IN (?)', [id, body.sharedFileIds]);
    }
    await conn.execute(
      "UPDATE damage_claims SET status = 'with_customer', team_message = ?, forwarded_at = UTC_TIMESTAMP(), response_due_at = UTC_TIMESTAMP() + INTERVAL ? HOUR WHERE id = ?",
      [body.message, DAMAGE_REPLY_HOURS, id],
    );
    await audit(conn, adminId, 'damage_forward', 'booking', Number(r.booking_id), { claim: id, sharedFiles: body.sharedFileIds.length });
    await notify(conn, Number(r.renter_id), {
      kind: 'damage_claim',
      title: 'About your booking: damage reported',
      body: `Our team needs your reply about booking ${bookingCode(r.public_id)} within ${DAMAGE_REPLY_HOURS} hours.`,
      link: `/bookings/${r.public_id}#damage`,
    });
  });
  return adminGet(id);
}

export async function reject(adminId: number, id: number, note: string): Promise<AdminDamageClaim> {
  await withTransaction(async (conn) => {
    const r = await claimRow(conn, id, true);
    if (r.status !== 'with_team') throw new HttpError(409, 'Only a claim not yet forwarded can be rejected this way.', 'claim_screened');
    await conn.execute("UPDATE damage_claims SET status = 'rejected', decision_note = ?, decided_by = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?", [note, adminId, id]);
    await audit(conn, adminId, 'damage_reject', 'booking', Number(r.booking_id), { claim: id, note });
    await notify(conn, Number(r.owner_id), { kind: 'damage_decided', title: `Damage claim on ${bookingCode(r.public_id)}`, body: `Our team could not take this claim further: ${note}`, link: `/owner/damage/${id}` });
    await flagOwner(conn, Number(r.owner_id));
  });
  return adminGet(id);
}

export async function decide(adminId: number, id: number, body: { liable: boolean; amountPaise?: number; note: string }): Promise<AdminDamageClaim> {
  const r0 = await claimRow(pool, id);
  if (!['with_customer', 'accepted', 'disputed'].includes(r0.status)) throw new HttpError(409, 'Forward the claim to the customer first (or it was already decided).', 'claim_not_ready');
  const amount = body.amountPaise ?? 0;
  if (body.liable && (amount < MIN_DAMAGE_CLAIM_PAISE || amount > Number(r0.amount_claimed_paise))) {
    throw new HttpError(400, `The amount must be from ${formatPaise(MIN_DAMAGE_CLAIM_PAISE)} to the ${formatPaise(Number(r0.amount_claimed_paise))} claimed.`, 'bad_amount');
  }
  // The refundable deposit pays first (minus Razorpay's fee on it, which the customer bears); a payment link is
  // only needed for damage above it. The link is created before the transaction (an outside call).
  const available = await depositAvailable(pool, Number(r0.booking_id));
  const fromDeposit = body.liable ? Math.min(amount, available) : 0;
  const rest = body.liable ? amount - fromDeposit : 0;
  const link = rest > 0
    ? await gateway.createPaymentLink({
        amountPaise: rest,
        description: `Elite Spaces: damage during booking ${bookingCode(r0.public_id)}`,
        referenceId: `damage-${id}-${crypto.randomBytes(3).toString('hex')}`,
        notes: { damage_claim: String(id) },
      })
    : null;
  await withTransaction(async (conn) => {
    const r = await claimRow(conn, id, true);
    if (!['with_customer', 'accepted', 'disputed'].includes(r.status)) throw new HttpError(409, 'This claim was already decided.', 'claim_decided');
    const code = bookingCode(r.public_id);
    if (body.liable) {
      const status = rest > 0 ? 'liable' : 'paid';
      await conn.execute(
        `UPDATE damage_claims SET status = ?, decided_amount_paise = ?, deposit_used_paise = ?, link_amount_paise = ?, decision_note = ?,
                decided_by = ?, decided_at = UTC_TIMESTAMP(), payment_link_id = ?, payment_link_url = ?, paid_at = ${rest > 0 ? 'NULL' : 'UTC_TIMESTAMP()'} WHERE id = ?`,
        [status, amount, fromDeposit, rest || null, body.note, adminId, link?.id ?? null, link?.url ?? null, id],
      );
      const fromDepositText = fromDeposit > 0 ? `${formatPaise(fromDeposit)} is kept from your refundable deposit` : '';
      await notify(conn, Number(r.renter_id), {
        kind: 'damage_decided',
        title: rest > 0 ? `Please pay ${formatPaise(rest)} for the damage` : `Damage of ${formatPaise(amount)} taken from your deposit`,
        body: `Our team decided about booking ${code}: ${body.note} ${[fromDepositText, rest > 0 ? `please pay the remaining ${formatPaise(rest)}; you can book again once it is paid` : 'the rest of your deposit is refunded'].filter(Boolean).join('; ')}.`,
        link: `/bookings/${r.public_id}#damage`,
      });
      await notify(conn, Number(r.owner_id), {
        kind: 'damage_decided',
        title: `Damage claim on ${code}: ${formatPaise(amount)} approved`,
        body: rest > 0
          ? `${formatPaise(fromDeposit)} comes from the customer's deposit in your next weekly payout; we are collecting the remaining ${formatPaise(rest)}.`
          : 'It comes from the customer\'s deposit and is added to your next weekly payout.',
        link: `/owner/damage/${id}`,
      });
    } else {
      await conn.execute("UPDATE damage_claims SET status = 'not_liable', decision_note = ?, decided_by = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?", [body.note, adminId, id]);
      await notify(conn, Number(r.renter_id), { kind: 'damage_decided', title: `Booking ${code}: no payment needed`, body: `Our team decided you do not need to pay. ${body.note} Your deposit is refunded.`, link: `/bookings/${r.public_id}#damage` });
      await notify(conn, Number(r.owner_id), { kind: 'damage_decided', title: `Damage claim on ${code}`, body: `Our team could not hold the customer responsible: ${body.note}`, link: `/owner/damage/${id}` });
      await flagOwner(conn, Number(r.owner_id));
    }
    await audit(conn, adminId, 'damage_decide', 'booking', Number(r.booking_id), { claim: id, liable: body.liable, amountPaise: body.liable ? amount : null, fromDeposit, rest, note: body.note });
    if (body.liable) await flagCustomer(conn, Number(r.renter_id));
  });
  return adminGet(id);
}

/** Deposit still held for a booking (not yet refunded), minus Razorpay's fee on it. */
async function depositAvailable(db: Db, bookingId: number): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT b.deposit_settled_at, p.amount_paise, p.deposit_paise, p.fee_paise FROM bookings b
       JOIN payments p ON p.booking_id = b.id AND p.status IN ('paid', 'refunded') WHERE b.id = ? ORDER BY p.id DESC LIMIT 1`,
    [bookingId],
  );
  const p = rows[0];
  if (!p || p.deposit_settled_at || Number(p.deposit_paise) <= 0) return 0;
  return Math.max(0, Number(p.deposit_paise) - feeSplit(p).depositFee);
}

async function flagCustomer(conn: PoolConnection, renterId: number) {
  if ((await liableClaims(conn, renterId)) < DAMAGE_CUSTOMER_FLAG_LIMIT) return;
  await notifyAdmins(conn, 'payments.manage', {
    kind: 'damage_flag',
    title: 'Customer flagged: repeated damage',
    body: `A customer has ${DAMAGE_CUSTOMER_FLAG_LIMIT} or more upheld damage claims in ${DAMAGE_FLAG_DAYS} days. Please review their account.`,
    link: '/admin/damage?status=liable',
  }, { collapse: true });
}
async function flagOwner(conn: PoolConnection, ownerId: number) {
  if ((await rejectedClaims(conn, ownerId)) < DAMAGE_OWNER_FLAG_LIMIT) return;
  await notifyAdmins(conn, 'payments.manage', {
    kind: 'damage_flag',
    title: 'Owner flagged: repeated rejected damage claims',
    body: `An owner has ${DAMAGE_OWNER_FLAG_LIMIT} or more rejected damage claims in ${DAMAGE_FLAG_DAYS} days. Please review.`,
    link: '/admin/damage?status=rejected',
  }, { collapse: true });
}

// ---------------------------------------------------------------- customer reply and payment

export async function respond(userId: number, id: number, body: { response: 'accept' | 'dispute'; note?: string }, photoPaths: string[]): Promise<CustomerDamageClaim> {
  assertCleanText(body.note);
  if (photoPaths.length > MAX_DAMAGE_PHOTOS) throw new HttpError(400, `Add up to ${MAX_DAMAGE_PHOTOS} photos.`, 'too_many_photos');
  const check = async (db: Db, lock: boolean) => {
    const r = await claimRow(db, id, lock);
    if (Number(r.renter_id) !== userId || HIDDEN_FROM_CUSTOMER.includes(r.status)) throw notFound();
    if (r.status !== 'with_customer') throw new HttpError(409, 'You have already replied, or our team has decided.', 'already_replied');
    if ((r.response_due_at as Date).getTime() < Date.now()) throw new HttpError(409, 'The time to reply has passed. Please chat with our team.', 'reply_window_passed');
    return r;
  };
  await check(pool, false);
  const stored: { key: string; mime: string; size: number }[] = [];
  try {
    for (const p of photoPaths) stored.push(await storeFile('damage', p, false));
    await withTransaction(async (conn) => {
      const r = await check(conn, true);
      await conn.execute('UPDATE damage_claims SET status = ?, customer_response = ?, customer_note = ?, responded_at = UTC_TIMESTAMP() WHERE id = ?', [
        body.response === 'accept' ? 'accepted' : 'disputed', body.response, body.note ?? null, id,
      ]);
      if (stored.length) {
        await conn.query('INSERT INTO damage_claim_files (claim_id, uploaded_by, kind, storage_key, mime_type, size_bytes) VALUES ?', [
          stored.map((f) => [id, 'customer', 'photo', f.key, f.mime, f.size]),
        ]);
      }
      await audit(conn, userId, 'damage_response', 'booking', Number(r.booking_id), { claim: id, response: body.response });
      await notifyAdmins(conn, 'payments.manage', {
        kind: 'damage_response',
        title: `Customer ${body.response === 'accept' ? 'accepted' : 'disputed'} a damage claim`,
        body: `Booking ${bookingCode(r.public_id)}. Please decide.`,
        link: `/admin/damage/${id}`,
      });
    });
  } catch (err) {
    await removeAll(stored.map((f) => f.key));
    throw err;
  }
  return customerGet(userId, id);
}

/** Webhook payment_link.paid (inside the webhook's transaction; repeats are ignored by payment_events). */
export async function linkPaid(conn: PoolConnection, linkId: string, paymentId: string | null): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(`${SELECT} WHERE c.payment_link_id = ? FOR UPDATE`, [linkId]);
  const r = rows[0];
  if (!r || r.status !== 'liable') return;
  await conn.execute("UPDATE damage_claims SET status = 'paid', paid_at = UTC_TIMESTAMP(), razorpay_payment_id = ? WHERE id = ?", [paymentId, r.id]);
  await audit(conn, null, 'damage_paid', 'booking', Number(r.booking_id), { claim: Number(r.id), payment: paymentId });
  await notify(conn, Number(r.renter_id), { kind: 'damage_paid', title: 'Payment received, thank you', body: `Booking ${bookingCode(r.public_id)} is settled. You can book again.`, link: `/bookings/${r.public_id}#damage` });
  await notify(conn, Number(r.owner_id), { kind: 'damage_paid', title: 'Damage compensation received', body: `${formatPaise(Number(r.decided_amount_paise))} for booking ${bookingCode(r.public_id)} will be in your next weekly payout.`, link: `/owner/damage/${r.id}` });
}

/** Development without Razorpay keys: "pays" the link through the normal signed webhook. */
export async function simulatePay(userId: number, id: number): Promise<void> {
  if (!gateway.isFake) throw new HttpError(404, 'Not found', 'not_found');
  const r = await claimRow(pool, id);
  if (Number(r.renter_id) !== userId || r.status !== 'liable' || !r.payment_link_id) throw notFound();
  const payment = (gateway as FakeGateway).payLink(r.payment_link_id);
  const body = Buffer.from(JSON.stringify({ event: 'payment_link.paid', payload: { payment_link: { entity: { id: r.payment_link_id, status: 'paid' } }, payment: { entity: { id: payment.id, amount: payment.amountPaise, status: 'captured' } } } }));
  const { handleWebhook } = await import('../payments/service');
  await handleWebhook(body, signWebhook(body), `evt_sim_${payment.id}`);
}

/** Unpaid upheld damage blocks new bookings (checked when holding a slot). */
export async function assertNoUnpaidDamage(db: Db, userId: number): Promise<void> {
  if ((await countWhere(db, "SELECT COUNT(*) AS n FROM damage_claims WHERE renter_id = ? AND status = 'liable'", [userId])) > 0) {
    throw new HttpError(409, 'Please pay the outstanding damage amount (see your bookings) before making a new booking.', 'damage_unpaid');
  }
}

// ---------------------------------------------------------------- check-in photos (customer, optional)

export const inCheckinWindow = (startsAt: Date, now = Date.now()) =>
  now >= startsAt.getTime() - DISPUTE_WINDOW_BEFORE_MINUTES * 60_000 && now <= startsAt.getTime() + CHECKIN_WINDOW_AFTER_MINUTES * 60_000;

export async function addCheckinPhotos(userId: number, publicId: string, photoPaths: string[]): Promise<number> {
  if (!photoPaths.length) throw new HttpError(400, 'Choose at least one photo.', 'photos_required');
  const check = async (db: Db, lock: boolean) => {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT b.id, b.renter_id, b.status, b.starts_at, (SELECT COUNT(*) FROM booking_checkin_files f WHERE f.booking_id = b.id) AS n
         FROM bookings b WHERE b.public_id = ?${lock ? ' FOR UPDATE' : ''}`,
      [publicId],
    );
    const b = rows[0];
    if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (b.status !== 'confirmed' && b.status !== 'completed') throw new HttpError(409, 'Check-in photos are for confirmed bookings.', 'not_confirmed');
    if (!inCheckinWindow(b.starts_at as Date)) throw new HttpError(409, `Check-in photos can be added up to ${CHECKIN_WINDOW_AFTER_MINUTES} minutes after the start.`, 'outside_checkin_window');
    if (Number(b.n) + photoPaths.length > MAX_CHECKIN_PHOTOS) throw new HttpError(409, `Up to ${MAX_CHECKIN_PHOTOS} check-in photos per booking.`, 'too_many_photos');
    return b;
  };
  await check(pool, false);
  const stored: { key: string; size: number }[] = [];
  try {
    for (const p of photoPaths) stored.push(await storeFile('checkin', p, false));
    return await withTransaction(async (conn) => {
      const b = await check(conn, true);
      await conn.query('INSERT INTO booking_checkin_files (booking_id, storage_key, size_bytes) VALUES ?', [stored.map((f) => [b.id, f.key, f.size])]);
      await audit(conn, userId, 'checkin_photos', 'booking', Number(b.id), { count: stored.length });
      return stored.length;
    });
  } catch (err) {
    await removeAll(stored.map((f) => f.key));
    throw err;
  }
}

// ---------------------------------------------------------------- account deletion

/** Removes the person's own claim texts and files (decisions and amounts stay). */
export async function purgeUserDamage(conn: PoolConnection, userId: number): Promise<string[]> {
  const [own] = await conn.query<RowDataPacket[]>(
    `SELECT f.id, f.storage_key FROM damage_claim_files f JOIN damage_claims c ON c.id = f.claim_id
      WHERE (f.uploaded_by = 'owner' AND c.owner_id = ?) OR (f.uploaded_by = 'customer' AND c.renter_id = ?)`,
    [userId, userId],
  );
  const [checkin] = await conn.query<RowDataPacket[]>(
    'SELECT f.id, f.storage_key FROM booking_checkin_files f JOIN bookings b ON b.id = f.booking_id WHERE b.renter_id = ?',
    [userId],
  );
  if (own.length) await conn.query('DELETE FROM damage_claim_files WHERE id IN (?)', [own.map((f) => f.id)]);
  if (checkin.length) await conn.query('DELETE FROM booking_checkin_files WHERE id IN (?)', [checkin.map((f) => f.id)]);
  await conn.execute('UPDATE damage_claims SET description = NULL WHERE owner_id = ?', [userId]);
  await conn.execute('UPDATE damage_claims SET customer_note = NULL WHERE renter_id = ?', [userId]);
  return [...own, ...checkin].map((f) => String(f.storage_key));
}
