// Payments and refunds (Razorpay). Rules (CLAUDE.md):
// - A booking counts as paid only when Razorpay's signed webhook confirms it; repeats are ignored.
// - Money is integer paise. Elite Spaces never pays Razorpay's fee: it is taken off the customer's refund
//   when they cancel, or charged to the studio's payout when the refund is not the customer's fault.
// - Refunds are sent by a job that retries safely and never refunds twice (one refund per payment).
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { DEPOSIT_RELEASE_HOURS, type AdminBooking, type CancelPreview, type CancellationPolicy, type PaymentOrder } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { fakeFee, gateway, verifyWebhookSignature, type FakeGateway } from '../../integrations/razorpay';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { customerRefund, refundPercent } from '../../utils/refundPolicy';
import { feeSplit } from '../../utils/fees';
import { occupiedSlots } from '../../utils/slots';
import { ownerRespondBy } from '../owner/service';
import { BOOKING_COLUMNS, toView } from '../bookings/service';
import { notifyBooking } from '../notifications/service';
import { linkPaid as damageLinkPaid } from '../damageClaims/service';

const MAX_REFUND_ATTEMPTS = 10;

// ---------------------------------------------------------------- checkout

/** Creates (or reuses) the Razorpay order for one of my held bookings. */
export async function createOrder(userId: number, publicId: string): Promise<PaymentOrder> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.id, b.public_id, b.renter_id, b.status, b.hold_expires_at, b.amount_paise, b.deposit_paise, s.name AS space_name, u.phone
       FROM bookings b JOIN spaces s ON s.id = b.space_id JOIN users u ON u.id = b.renter_id
      WHERE b.public_id = ?`,
    [publicId],
  );
  const b = rows[0];
  if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  if (b.status !== 'held' || (b.hold_expires_at as Date).getTime() <= Date.now()) {
    throw new HttpError(409, 'This booking is no longer waiting for payment. Please pick the slot again.', 'not_payable');
  }
  // One payment: the booking price plus the refundable deposit.
  const total = Number(b.amount_paise) + Number(b.deposit_paise ?? 0);
  const base = {
    amountPaise: total,
    currency: 'INR' as const,
    keyId: gateway.keyId,
    isFake: gateway.isFake,
    bookingId: b.public_id as string,
    description: `Booking at ${b.space_name}`,
    contact: b.phone as string,
  };
  // Pressing Pay twice reuses the same order.
  const [existing] = await pool.query<RowDataPacket[]>(
    "SELECT razorpay_order_id FROM payments WHERE booking_id = ? AND status = 'created' AND amount_paise = ? ORDER BY id DESC LIMIT 1",
    [b.id, total],
  );
  if (existing[0]) return { ...base, orderId: existing[0].razorpay_order_id };

  const order = await gateway.createOrder({ amountPaise: total, receipt: b.public_id, notes: { booking: b.public_id } });
  await pool.execute('INSERT INTO payments (booking_id, razorpay_order_id, amount_paise, deposit_paise, status) VALUES (?, ?, ?, ?, ?)', [
    b.id, order.id, total, Number(b.deposit_paise ?? 0), 'created',
  ]);
  return { ...base, orderId: order.id };
}

// ---------------------------------------------------------------- webhook

interface WebhookPayment {
  id: string;
  order_id?: string;
  amount: number;
  fee?: number | null;
  method?: string;
  status?: string;
}
interface WebhookRefund {
  id: string;
  payment_id: string;
  amount: number;
  notes?: Record<string, string> | unknown[];
}
interface WebhookEvent {
  event: string;
  payload: { payment?: { entity: WebhookPayment }; refund?: { entity: WebhookRefund }; payment_link?: { entity: { id: string; status?: string } } };
}

/**
 * Handles one webhook delivery. Returns 'ignored' for repeats. Throws 400 for a bad signature.
 * Everything (including recording the event id) is one transaction, so a failure lets Razorpay retry.
 */
export async function handleWebhook(rawBody: Buffer, signature: string, eventId: string | undefined): Promise<'processed' | 'ignored'> {
  if (!verifyWebhookSignature(rawBody, signature)) throw new HttpError(400, 'Invalid signature', 'bad_signature');
  let event: WebhookEvent;
  try {
    event = JSON.parse(rawBody.toString('utf8')) as WebhookEvent;
  } catch {
    throw new HttpError(400, 'Invalid body', 'bad_body');
  }
  const paymentEntity = event.payload?.payment?.entity;
  // Razorpay sends an event id header; fall back to a stable id built from the event and payment.
  const id = (eventId && eventId.slice(0, 64)) || `${event.event}:${paymentEntity?.id ?? event.payload?.refund?.entity?.id ?? event.payload?.payment_link?.entity?.id ?? 'none'}`.slice(0, 64);

  // The payment fee may be missing from the event; ask Razorpay before opening the transaction.
  if (event.event === 'payment.captured' && paymentEntity && (paymentEntity.fee === undefined || paymentEntity.fee === null)) {
    paymentEntity.fee = await gateway.fetchPayment(paymentEntity.id).then((p) => p.feePaise).catch(() => null);
  }

  return withTransaction(async (conn) => {
    const [ins] = await conn.execute<ResultSetHeader>(
      'INSERT IGNORE INTO payment_events (event_id, event_type, razorpay_payment_id) VALUES (?, ?, ?)',
      [id, String(event.event).slice(0, 60), paymentEntity?.id ?? event.payload?.refund?.entity?.payment_id ?? null],
    );
    if (ins.affectedRows === 0) return 'ignored';
    switch (event.event) {
      case 'payment.captured':
        if (paymentEntity) await paymentCaptured(conn, paymentEntity);
        break;
      case 'payment.failed':
        if (paymentEntity?.order_id) {
          await conn.execute("UPDATE payments SET status = 'failed' WHERE razorpay_order_id = ? AND status = 'created'", [paymentEntity.order_id]);
        }
        break;
      case 'payment_link.paid': {
        const link = event.payload?.payment_link?.entity;
        if (link?.id) await damageLinkPaid(conn, String(link.id), paymentEntity?.id ?? null);
        break;
      }
      case 'refund.processed':
      case 'refund.failed':
        if (event.payload.refund?.entity) await refundUpdate(conn, event.payload.refund.entity, event.event === 'refund.processed');
        break;
      default:
        break; // other events are recorded and ignored
    }
    return 'processed';
  });
}

async function paymentCaptured(conn: PoolConnection, p: WebhookPayment): Promise<void> {
  if (!p.order_id) return;
  const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM payments WHERE razorpay_order_id = ? FOR UPDATE', [p.order_id]);
  const pay = rows[0];
  if (!pay) {
    console.error('[payments] captured payment for an unknown order', p.order_id);
    return;
  }
  if (pay.razorpay_payment_id === p.id) return; // already handled
  if (pay.razorpay_payment_id) {
    console.error('[payments] a second payment for the same order needs a manual refund', p.order_id);
    return;
  }
  if (Number(p.amount) !== Number(pay.amount_paise)) {
    // Razorpay enforces the order amount, so this should never happen; leave it for an admin.
    console.error('[payments] amount does not match the order', p.order_id);
    return;
  }
  // If Razorpay did not tell us the fee, use its usual rate (2% + GST) so refunds can still be worked out.
  const fee = p.fee === undefined || p.fee === null ? fakeFee(Number(p.amount)) : Number(p.fee);
  await conn.execute(
    "UPDATE payments SET razorpay_payment_id = ?, status = 'paid', fee_paise = ?, method = ?, captured_at = UTC_TIMESTAMP() WHERE id = ?",
    [p.id, fee, p.method ? String(p.method).slice(0, 30) : null, pay.id],
  );

  const [brows] = await conn.query<RowDataPacket[]>(
    `SELECT b.*, s.instant_book, s.buffer_minutes, s.status AS space_status
       FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.id = ? FOR UPDATE`,
    [pay.booking_id],
  );
  const b = brows[0];
  let ok = b.status === 'held';
  if (!ok && b.status === 'cancelled' && b.cancel_reason === 'hold_expired') {
    // Paid after the 10-minute hold ended: keep the booking if the time is still free.
    ok = await retakeSlots(conn, b);
  }
  if (!ok) {
    const reason = b.cancel_reason === 'hold_expired' ? 'Paid after the hold ended and the time was taken' : 'Paid for a booking that was already cancelled';
    // Not the customer's fault when the time was taken: full refund, fee to the studio (owner decision).
    const lateNotTheirFault = b.cancel_reason === 'hold_expired';
    await createRefund(conn, Number(b.id), { feeChargedTo: lateNotTheirFault ? 'owner' : 'customer', requestedBy: 'system', actorId: null, reason });
    await audit(conn, null, 'payment_refund_unbookable', 'booking', Number(b.id), { reason });
    return;
  }
  if (b.instant_book) {
    await conn.execute("UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL, cancelled_by = NULL, cancel_reason = NULL WHERE id = ?", [b.id]);
  } else {
    await conn.execute(
      "UPDATE bookings SET status = 'awaiting_owner', hold_expires_at = NULL, owner_respond_by = ?, cancelled_by = NULL, cancel_reason = NULL WHERE id = ?",
      [ownerRespondBy(b.starts_at as Date), b.id],
    );
  }
  await audit(conn, null, 'payment_captured', 'booking', Number(b.id), { payment: p.id, instant: Boolean(b.instant_book) });
  await notifyBooking(conn, Number(b.id), b.instant_book ? 'instant' : 'request');
}

/** Takes the time slots again for a booking whose hold expired. False if the time was taken or blocked meanwhile. */
async function retakeSlots(conn: PoolConnection, b: RowDataPacket): Promise<boolean> {
  if (b.space_status !== 'verified' || (b.starts_at as Date).getTime() <= Date.now()) return false;
  const [blocks] = await conn.query<RowDataPacket[]>(
    'SELECT 1 FROM availability_blocks WHERE space_id = ? AND starts_at < ? AND ends_at > ? LIMIT 1',
    [b.space_id, b.ends_at, b.starts_at],
  );
  if (blocks[0]) return false;
  const slots = occupiedSlots(b.starts_at as Date, Number(b.duration_minutes), Number(b.buffer_minutes));
  try {
    await conn.query('INSERT INTO booking_slots (space_id, slot_start, booking_id) VALUES ?', [slots.map((s) => [b.space_id, s, b.id])]);
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_DUP_ENTRY') return false;
    throw err;
  }
}

async function refundUpdate(conn: PoolConnection, r: WebhookRefund, processed: boolean): Promise<void> {
  const notes = (r.notes && !Array.isArray(r.notes) ? r.notes : {}) as Record<string, string>;
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT * FROM refunds WHERE razorpay_refund_id = ? OR id = ? FOR UPDATE',
    [r.id, Number(notes.refund_ref) || 0],
  );
  const row = rows[0];
  if (!row) return;
  if (processed) await markRefundProcessed(conn, row, r.id);
  else await conn.execute("UPDATE refunds SET razorpay_refund_id = ?, status = 'failed', last_error = 'Razorpay could not process the refund' WHERE id = ?", [r.id, row.id]);
}

async function markRefundProcessed(conn: PoolConnection, row: RowDataPacket, razorpayRefundId: string): Promise<void> {
  if (row.status === 'processed') return;
  await conn.execute("UPDATE refunds SET razorpay_refund_id = ?, status = 'processed', processed_at = UTC_TIMESTAMP(), last_error = NULL WHERE id = ?", [razorpayRefundId, row.id]);
  if (row.purpose === 'deposit') {
    if (row.booking_id) await notifyBooking(conn, Number(row.booking_id), 'refunded');
    return; // the deposit coming back changes neither the payment nor the booking status
  }
  await conn.execute("UPDATE payments SET status = 'refunded' WHERE id = ?", [row.payment_id]);
  if (row.booking_id) {
    await conn.execute("UPDATE bookings SET status = 'refunded' WHERE id = ? AND status = 'cancelled'", [row.booking_id]);
    await notifyBooking(conn, Number(row.booking_id), 'refunded');
  }
}

// ---------------------------------------------------------------- refunds

interface RefundRequest {
  feeChargedTo: 'customer' | 'owner';
  requestedBy: 'renter' | 'owner' | 'admin' | 'system';
  actorId: number | null;
  reason: string;
  /** Default: everything (minus the fee when the customer pays it). */
  amountPaise?: number;
}

/** Records a refund for a booking's paid payment (sent to Razorpay by the refund job). Returns the amount, or 0. */
async function createRefund(conn: PoolConnection, bookingId: number, req: RefundRequest): Promise<number> {
  const [pays] = await conn.query<RowDataPacket[]>(
    "SELECT id, amount_paise, deposit_paise, fee_paise FROM payments WHERE booking_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1 FOR UPDATE",
    [bookingId],
  );
  const pay = pays[0];
  if (!pay) return 0;
  // Refunds here are for the booking price only; the deposit has its own refund (releaseDeposits).
  const { priceFee: fee } = feeSplit(pay);
  const price = Number(pay.amount_paise) - Number(pay.deposit_paise ?? 0);
  const max = req.feeChargedTo === 'customer' ? Math.max(0, price - fee) : price;
  const amount = Math.min(req.amountPaise ?? max, max);
  if (amount <= 0) return 0;
  const [ins] = await conn.execute<ResultSetHeader>(
    `INSERT IGNORE INTO refunds (payment_id, booking_id, amount_paise, fee_paise, fee_charged_to, requested_by, actor_id, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [pay.id, bookingId, amount, fee, req.feeChargedTo, req.requestedBy, req.actorId, req.reason.slice(0, 255)],
  );
  if (ins.affectedRows === 0) throw new HttpError(409, 'This payment has already been refunded.', 'already_refunded');
  return amount;
}

/**
 * Refund after an upheld "space not ready" report (inside the caller's transaction). The owner pays Razorpay's fee;
 * amountPaise undefined = everything the customer paid.
 */
export async function disputeRefund(conn: PoolConnection, bookingId: number, adminId: number, reason: string, amountPaise?: number): Promise<number> {
  return createRefund(conn, bookingId, { feeChargedTo: 'owner', requestedBy: 'admin', actorId: adminId, reason, amountPaise });
}

async function lockRenterBooking(conn: PoolConnection, publicId: string, userId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT b.*, s.cancellation_policy FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.public_id = ? FOR UPDATE`,
    [publicId],
  );
  const b = rows[0];
  if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return b;
}

async function paidPayment(db: PoolConnection | typeof pool, bookingId: number): Promise<RowDataPacket | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, amount_paise, deposit_paise, fee_paise FROM payments WHERE booking_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1",
    [bookingId],
  );
  return rows[0] ?? null;
}

/** What a customer would get back if they cancelled now. Requests not yet approved: everything minus the fee. */
function previewFor(b: RowDataPacket, pay: RowDataPacket | null, now = new Date()): CancelPreview {
  const policy = b.cancellation_policy as CancellationPolicy;
  const amount = Number(b.amount_paise);
  const { priceFee: fee, depositFee } = pay ? feeSplit(pay) : { priceFee: 0, depositFee: 0 };
  const deposit = pay ? Number(pay.deposit_paise ?? 0) : 0;
  const base = { policy, amountPaise: amount, feePaise: fee, depositRefundPaise: Math.max(0, deposit - depositFee) };
  if (!['confirmed', 'awaiting_owner'].includes(b.status)) {
    return { ...base, canCancel: false, reason: 'Only paid, upcoming bookings can be cancelled here.', refundPercent: 0, refundPaise: 0 };
  }
  if ((b.starts_at as Date).getTime() <= now.getTime()) {
    return { ...base, canCancel: false, reason: 'This booking has already started.', refundPercent: 0, refundPaise: 0 };
  }
  const percent = b.status === 'awaiting_owner' ? 100 : refundPercent(policy, b.starts_at as Date, now);
  return { ...base, canCancel: true, reason: null, refundPercent: percent, refundPaise: pay ? customerRefund(amount, percent, fee) : 0 };
}

export async function cancelPreview(userId: number, publicId: string): Promise<CancelPreview> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT b.*, s.cancellation_policy FROM bookings b JOIN spaces s ON s.id = b.space_id WHERE b.public_id = ?',
    [publicId],
  );
  const b = rows[0];
  if (!b || Number(b.renter_id) !== userId) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return previewFor(b, await paidPayment(pool, Number(b.id)));
}

/**
 * The customer cancels a paid booking. They confirm the refund they saw; if the amount changed meanwhile
 * (e.g. a 24-hour line passed), they get 409 and see the new amount first.
 */
export async function cancelPaidBooking(userId: number, publicId: string, expectedRefundPaise: number): Promise<number> {
  return withTransaction(async (conn) => {
    const b = await lockRenterBooking(conn, publicId, userId);
    const preview = previewFor(b, await paidPayment(conn, Number(b.id)));
    if (!preview.canCancel) throw new HttpError(409, preview.reason ?? 'This booking cannot be cancelled.', 'not_cancellable');
    if (preview.refundPaise !== expectedRefundPaise) {
      throw new HttpError(409, 'The refund amount has changed. Please check it again before cancelling.', 'refund_changed');
    }
    await conn.execute(
      "UPDATE bookings SET status = 'cancelled', cancelled_by = 'renter', cancel_reason = 'Cancelled by the customer', owner_respond_by = NULL WHERE id = ?",
      [b.id],
    );
    await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [b.id]);
    const refunded = preview.refundPaise > 0
      ? await createRefund(conn, Number(b.id), { feeChargedTo: 'customer', requestedBy: 'renter', actorId: userId, reason: `Customer cancelled (${preview.refundPercent}% under the ${preview.policy} rule)`, amountPaise: preview.refundPaise })
      : 0;
    await audit(conn, userId, 'booking_cancel_paid', 'booking', Number(b.id), { refundPaise: refunded, percent: preview.refundPercent });
    await notifyBooking(conn, Number(b.id), 'customer_cancelled');
    return refunded;
  });
}

/** Admin cancels any paid or held booking, with a full or partial refund and who pays the fee. */
export async function adminCancel(
  adminId: number,
  publicId: string,
  body: { reason: string; feeChargedTo: 'customer' | 'owner'; refundPaise?: number },
): Promise<number> {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM bookings WHERE public_id = ? FOR UPDATE', [publicId]);
    const b = rows[0];
    if (!b) throw new HttpError(404, 'Booking not found', 'booking_not_found');
    if (!['held', 'awaiting_owner', 'confirmed'].includes(b.status)) {
      throw new HttpError(409, 'Only held, waiting or confirmed bookings can be cancelled.', 'not_cancellable');
    }
    await conn.execute(
      "UPDATE bookings SET status = 'cancelled', cancelled_by = 'admin', cancel_reason = ?, owner_respond_by = NULL, hold_expires_at = NULL WHERE id = ?",
      [`Cancelled by Elite Spaces: ${body.reason}`.slice(0, 255), b.id],
    );
    await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [b.id]);
    const refunded = await createRefund(conn, Number(b.id), {
      feeChargedTo: body.feeChargedTo, requestedBy: 'admin', actorId: adminId, reason: body.reason, amountPaise: body.refundPaise,
    });
    await audit(conn, adminId, 'booking_admin_cancel', 'booking', Number(b.id), { reason: body.reason, refundPaise: refunded, feeChargedTo: body.feeChargedTo });
    // A hold was never paid, so nobody needs telling.
    if (b.status !== 'held') await notifyBooking(conn, Number(b.id), 'team_cancelled');
    return refunded;
  });
}

/**
 * Job (every 5 minutes):
 * 1. Bookings declined by the studio (or not answered in time) are marked refund_due: create their full refund,
 *    with the fee charged to the studio (not the customer's fault).
 * 2. Send pending refunds to Razorpay. Before sending again, check Razorpay for one we already sent
 *    (refund_ref note), so a refund is never paid twice.
 */
export async function processRefunds(): Promise<{ created: number; sent: number; failed: number }> {
  let created = await releaseDeposits();
  let sent = 0;
  let failed = 0;
  const [due] = await pool.query<RowDataPacket[]>('SELECT id FROM bookings WHERE refund_due = 1 LIMIT 200');
  for (const row of due) {
    const amount = await withTransaction(async (conn) => {
      const [[b]] = await conn.query<RowDataPacket[]>('SELECT id, refund_due, cancelled_by, cancel_reason FROM bookings WHERE id = ? FOR UPDATE', [row.id]);
      if (!b?.refund_due) return 0;
      await conn.execute('UPDATE bookings SET refund_due = 0 WHERE id = ?', [b.id]);
      return createRefund(conn, Number(b.id), {
        feeChargedTo: 'owner',
        requestedBy: b.cancelled_by === 'owner' ? 'owner' : 'system',
        actorId: null,
        reason: b.cancel_reason ?? 'Declined by the space',
      }).catch((err) => (err instanceof HttpError && err.code === 'already_refunded' ? 0 : Promise.reject(err)));
    });
    if (amount > 0) created += 1;
  }

  const [pending] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.amount_paise, p.razorpay_payment_id FROM refunds r JOIN payments p ON p.id = r.payment_id
      WHERE r.status = 'pending' AND r.razorpay_refund_id IS NULL AND r.attempts < ? ORDER BY r.id LIMIT 50`,
    [MAX_REFUND_ATTEMPTS],
  );
  for (const r of pending) {
    await pool.execute('UPDATE refunds SET attempts = attempts + 1 WHERE id = ?', [r.id]);
    try {
      const ref = String(r.id);
      const already = (await gateway.listRefunds(r.razorpay_payment_id)).find((x) => x.notes?.refund_ref === ref);
      const result = already ?? (await gateway.createRefund(r.razorpay_payment_id, { amountPaise: Number(r.amount_paise), notes: { refund_ref: ref } }));
      await withTransaction(async (conn) => {
        const [[row]] = await conn.query<RowDataPacket[]>('SELECT * FROM refunds WHERE id = ? FOR UPDATE', [r.id]);
        if (result.status === 'processed') await markRefundProcessed(conn, row, result.id);
        else await conn.execute('UPDATE refunds SET razorpay_refund_id = ?, last_error = NULL WHERE id = ?', [result.id, r.id]);
      });
      sent += 1;
    } catch (err) {
      failed += 1;
      const message = (err instanceof Error ? err.message : 'Refund failed').slice(0, 250);
      await pool.execute(
        `UPDATE refunds SET last_error = ?, status = IF(attempts >= ?, 'failed', status) WHERE id = ?`,
        [message, MAX_REFUND_ATTEMPTS, r.id],
      );
    }
  }
  return { created, sent, failed };
}

/**
 * Refundable deposits (part of processRefunds, every 5 minutes): refunded at once for cancelled bookings and after
 * a damage decision, and 48 h after the end for others, unless a damage claim is still open. What a damage decision kept for the owner
 * stays back. Razorpay's fee on the deposit part comes off the refund (decision 2a); when the booking price was
 * refunded with the fee charged to the owner (not the customer's fault), the owner pays the deposit fee too.
 */
export async function releaseDeposits(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>(
    `SELECT b.id FROM bookings b
      WHERE b.deposit_paise > 0 AND b.deposit_settled_at IS NULL
        AND EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id AND p.status IN ('paid', 'refunded') AND p.deposit_paise > 0)
        AND (b.status IN ('cancelled', 'refunded')
             OR (b.status IN ('confirmed', 'completed', 'no_show') AND b.ends_at <= UTC_TIMESTAMP() - INTERVAL ? HOUR)
             -- a damage decision settles the deposit straight away
             OR EXISTS (SELECT 1 FROM damage_claims d2 WHERE d2.booking_id = b.id AND d2.status IN ('liable', 'paid', 'not_liable')))
        AND NOT EXISTS (SELECT 1 FROM damage_claims d WHERE d.booking_id = b.id AND d.status IN ('with_team', 'with_customer', 'accepted', 'disputed'))
      LIMIT 200`,
    [DEPOSIT_RELEASE_HOURS],
  );
  let created = 0;
  for (const row of due) {
    const made = await withTransaction(async (conn) => {
      const [[b]] = await conn.query<RowDataPacket[]>('SELECT id, deposit_paise, deposit_settled_at FROM bookings WHERE id = ? FOR UPDATE', [row.id]);
      if (!b || b.deposit_settled_at) return false;
      const [pays] = await conn.query<RowDataPacket[]>(
        "SELECT id, amount_paise, deposit_paise, fee_paise FROM payments WHERE booking_id = ? AND status IN ('paid', 'refunded') AND deposit_paise > 0 ORDER BY id DESC LIMIT 1",
        [b.id],
      );
      const pay = pays[0];
      await conn.execute('UPDATE bookings SET deposit_settled_at = UTC_TIMESTAMP() WHERE id = ?', [b.id]);
      if (!pay) return false;
      const [[claim]] = await conn.query<RowDataPacket[]>('SELECT COALESCE(SUM(deposit_used_paise), 0) AS kept FROM damage_claims WHERE booking_id = ?', [b.id]);
      const [[priceRefund]] = await conn.query<RowDataPacket[]>("SELECT fee_charged_to FROM refunds WHERE payment_id = ? AND purpose = 'booking' LIMIT 1", [pay.id]);
      const feeTo: 'customer' | 'owner' = priceRefund?.fee_charged_to === 'owner' ? 'owner' : 'customer';
      const { depositFee } = feeSplit(pay);
      const deposit = Number(pay.deposit_paise);
      const kept = Math.min(deposit, Number(claim.kept));
      const amount = Math.max(0, deposit - kept - (feeTo === 'customer' ? depositFee : 0));
      if (amount > 0) {
        await conn.execute(
          `INSERT IGNORE INTO refunds (payment_id, booking_id, purpose, amount_paise, fee_paise, fee_charged_to, requested_by, actor_id, reason)
           VALUES (?, ?, 'deposit', ?, ?, ?, 'system', NULL, ?)`,
          [pay.id, b.id, amount, depositFee, feeTo, kept > 0 ? 'Deposit back, minus the damage amount kept' : 'Refundable deposit'],
        );
      }
      await audit(conn, null, 'deposit_release', 'booking', Number(b.id), { refundPaise: amount, keptPaise: kept, feeTo });
      return amount > 0;
    });
    if (made) created += 1;
  }
  return created;
}

// ---------------------------------------------------------------- development: simulate a payment

/**
 * Development and tests without Razorpay keys: "pays" the booking's order with the fake Razorpay and delivers
 * a properly signed payment.captured webhook through the normal webhook code. Never available in production.
 */
export async function simulatePayment(userId: number, publicId: string): Promise<'processed' | 'ignored'> {
  if (!gateway.isFake) throw new HttpError(404, 'Not found', 'not_found');
  const order = await createOrder(userId, publicId);
  const payment = (gateway as FakeGateway).pay(order.orderId);
  const body = Buffer.from(
    JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: payment.id, order_id: order.orderId, amount: payment.amountPaise, fee: payment.feePaise, method: payment.method, status: 'captured' } } },
    }),
  );
  const { signWebhook } = await import('../../integrations/razorpay');
  return handleWebhook(body, signWebhook(body), `evt_FAKE_${payment.id}`);
}


// ---------------------------------------------------------------- admin: bookings

const ADMIN_BOOKING_SELECT = `
  SELECT ${BOOKING_COLUMNS}, o.name AS owner_name, u.name AS renter_name, u.phone AS renter_phone,
         b.cancelled_by, b.cancel_reason, s.slug AS space_slug,
         p.razorpay_order_id, p.razorpay_payment_id, p.status AS payment_status, p.fee_paise AS payment_fee, p.method AS payment_method
    FROM bookings b
    JOIN spaces s ON s.id = b.space_id
    JOIN users o ON o.id = s.owner_id
    JOIN users u ON u.id = b.renter_id
    LEFT JOIN payments p ON p.id = (SELECT MAX(p2.id) FROM payments p2 WHERE p2.booking_id = b.id)`;

function toAdminBooking(r: RowDataPacket): AdminBooking {
  return {
    ...toView(r),
    spaceSlug: r.space_slug,
    ownerName: r.owner_name ?? null,
    customer: { name: r.renter_name ?? null, phone: r.renter_phone },
    cancelledBy: r.cancelled_by ?? null,
    cancelReason: r.cancel_reason ?? null,
    payment: r.razorpay_order_id
      ? { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id ?? null, status: r.payment_status, feePaise: r.payment_fee === null ? null : Number(r.payment_fee), method: r.payment_method ?? null }
      : null,
  };
}

/** Admin search: booking code (ES-XXXXXX), customer phone digits, or status. Newest first. */
export async function adminListBookings(q: { q?: string; status?: string }): Promise<AdminBooking[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const text = (q.q ?? '').trim();
  const code = /^ES-?([0-9A-F]{6})$/i.exec(text);
  if (code) {
    where.push("REPLACE(b.public_id, '-', '') LIKE ?");
    params.push(`${code[1].toLowerCase()}%`);
  } else if (/^\+?\d{4,13}$/.test(text.replace(/\s/g, ''))) {
    where.push('u.phone LIKE ?');
    params.push(`%${text.replace(/\D/g, '')}%`);
  }
  if (q.status) {
    where.push('b.status = ?');
    params.push(q.status);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ADMIN_BOOKING_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.id DESC LIMIT 100`,
    params,
  );
  return rows.map(toAdminBooking);
}

export async function adminGetBooking(publicId: string): Promise<AdminBooking> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_BOOKING_SELECT} WHERE b.public_id = ?`, [publicId]);
  if (!rows[0]) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return toAdminBooking(rows[0]);
}

export { feeSplit };
