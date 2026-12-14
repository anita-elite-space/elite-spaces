// Weekly owner payouts (Monday-Sunday, India time). For each owner:
//   gross      = what customers paid for that week's completed (or no-show) bookings, by end time
//   commission = Elite Spaces' commission on those bookings (stored on each booking, integer paise)
//   fees       = Razorpay fees charged to the studio by refunds created that week
//   net        = gross - commission - fees
// A paid week never changes; a pending week can be recalculated. Owners see only net and booking count.
import type { RowDataPacket } from 'mysql2/promise';
import type { AdminPayout, OwnerPayout } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { formatPaise } from '../../utils/money';
import { notify } from '../notifications/service';

const DAY = 86_400_000;

/** Plain-date arithmetic ("YYYY-MM-DD"), no time zone involved. */
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const istDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
export const mondayOf = (day: string) => {
  const wd = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, wd === 0 ? -6 : 1 - wd);
};
/** The Monday of last week (India time): the week the Monday job pays out. */
export const lastWeekMonday = (now = new Date()) => addDays(mondayOf(istDay(now)), -7);

/** Rupees with 2 decimals from paise, without floating point ("-12.05" style for negatives). */
export function paiseToRupeesText(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export async function calculateWeek(monday: string, actorId: number | null): Promise<AdminPayout[]> {
  if (mondayOf(monday) !== monday) throw new HttpError(400, 'Choose the Monday that starts the week.', 'not_monday');
  const sunday = addDays(monday, 6);
  if (Date.parse(`${addDays(monday, 7)}T00:00:00+05:30`) > Date.now()) {
    throw new HttpError(409, 'This week has not finished yet.', 'week_not_finished');
  }
  const from = new Date(`${monday}T00:00:00+05:30`);
  const to = new Date(`${addDays(monday, 7)}T00:00:00+05:30`);

  await withTransaction(async (conn) => {
    const [earned] = await conn.query<RowDataPacket[]>(
      // Disputes: an open report holds the booking back; a decided one is paid in the week it was decided (if later),
      // so a booking is never paid and then clawed back. Partial refunds come off the gross (commission was recalculated).
      `SELECT s.owner_id, COUNT(*) AS n,
              SUM(b.amount_paise - COALESCE((SELECT SUM(r.amount_paise) FROM refunds r WHERE r.booking_id = b.id AND r.purpose = 'booking'), 0)) AS gross,
              SUM(b.commission_paise) AS commission
         FROM bookings b JOIN spaces s ON s.id = b.space_id
         LEFT JOIN booking_disputes d ON d.booking_id = b.id
        WHERE b.status IN ('completed', 'no_show')
          AND (d.id IS NULL OR d.status IN ('partial', 'rejected'))
          AND GREATEST(b.ends_at, COALESCE(d.decided_at, b.ends_at)) >= ? AND GREATEST(b.ends_at, COALESCE(d.decided_at, b.ends_at)) < ?
        GROUP BY s.owner_id`,
      [from, to],
    );
    const [fees] = await conn.query<RowDataPacket[]>(
      `SELECT s.owner_id, SUM(r.fee_paise) AS fees
         FROM refunds r JOIN bookings b ON b.id = r.booking_id JOIN spaces s ON s.id = b.space_id
        WHERE r.fee_charged_to = 'owner' AND r.created_at >= ? AND r.created_at < ?
        GROUP BY s.owner_id`,
      [from, to],
    );
    // Damage compensation: kept from a deposit (week of the decision) or paid by link (week it was paid).
    const [damage] = await conn.query<RowDataPacket[]>(
      `SELECT owner_id, SUM(amount) AS damage FROM (
         SELECT owner_id, deposit_used_paise AS amount FROM damage_claims WHERE deposit_used_paise > 0 AND decided_at >= ? AND decided_at < ?
         UNION ALL
         SELECT owner_id, link_amount_paise AS amount FROM damage_claims WHERE status = 'paid' AND link_amount_paise > 0 AND paid_at >= ? AND paid_at < ?
       ) x GROUP BY owner_id`,
      [from, to, from, to],
    );
    const byOwner = new Map<number, { n: number; gross: number; commission: number; fees: number; damage: number }>();
    for (const e of earned) byOwner.set(Number(e.owner_id), { n: Number(e.n), gross: Number(e.gross), commission: Number(e.commission), fees: 0, damage: 0 });
    for (const f of fees) {
      const row = byOwner.get(Number(f.owner_id)) ?? { n: 0, gross: 0, commission: 0, fees: 0, damage: 0 };
      row.fees = Number(f.fees);
      byOwner.set(Number(f.owner_id), row);
    }
    for (const d of damage) {
      const row = byOwner.get(Number(d.owner_id)) ?? { n: 0, gross: 0, commission: 0, fees: 0, damage: 0 };
      row.damage = Number(d.damage);
      byOwner.set(Number(d.owner_id), row);
    }

    const [existing] = await conn.query<RowDataPacket[]>(
      'SELECT id, owner_id, status FROM payouts WHERE period_start = ? AND period_end = ? FOR UPDATE',
      [monday, sunday],
    );
    const paid = new Set(existing.filter((p) => p.status === 'paid').map((p) => Number(p.owner_id)));
    // Pending rows that no longer have anything to pay are removed.
    for (const p of existing) {
      if (p.status === 'pending' && !byOwner.has(Number(p.owner_id))) await conn.execute('DELETE FROM payouts WHERE id = ?', [p.id]);
    }
    for (const [ownerId, v] of byOwner) {
      if (paid.has(ownerId)) continue; // a paid week never changes
      const net = v.gross - v.commission - v.fees + v.damage;
      await conn.execute(
        `INSERT INTO payouts (owner_id, period_start, period_end, booking_count, gross_paise, commission_paise, fees_paise, damage_paise, net_paise, status, calculated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', UTC_TIMESTAMP())
         ON DUPLICATE KEY UPDATE booking_count = VALUES(booking_count), gross_paise = VALUES(gross_paise),
           commission_paise = VALUES(commission_paise), fees_paise = VALUES(fees_paise), damage_paise = VALUES(damage_paise), net_paise = VALUES(net_paise),
           calculated_at = UTC_TIMESTAMP()`,
        [ownerId, monday, sunday, v.n, v.gross, v.commission, v.fees, v.damage, net],
      );
    }
    await audit(conn, actorId, 'payout_calculate', 'payout_week', null, { week: monday, owners: byOwner.size });
  });
  return adminPayouts(monday);
}

const ADMIN_SELECT = `
  SELECT p.*, u.name AS owner_name, u.phone AS owner_phone
    FROM payouts p JOIN users u ON u.id = p.owner_id`;

const dateText = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(d));

function toOwnerPayout(r: RowDataPacket): OwnerPayout {
  return {
    id: Number(r.id),
    periodStart: dateText(r.period_start),
    periodEnd: dateText(r.period_end),
    bookingCount: Number(r.booking_count),
    netPaise: Number(r.net_paise),
    status: r.status,
    paidAt: r.paid_at ? (r.paid_at as Date).toISOString() : null,
    bankReference: r.bank_reference ?? null,
  };
}

function toAdminPayout(r: RowDataPacket): AdminPayout {
  return {
    ...toOwnerPayout(r),
    owner: { id: Number(r.owner_id), name: r.owner_name ?? null, phone: r.owner_phone },
    grossPaise: Number(r.gross_paise),
    commissionPaise: Number(r.commission_paise),
    feesPaise: Number(r.fees_paise),
    damagePaise: Number(r.damage_paise ?? 0),
    calculatedAt: (r.calculated_at as Date).toISOString(),
  };
}

export async function adminPayouts(monday: string): Promise<AdminPayout[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE p.period_start = ? ORDER BY p.net_paise DESC`, [monday]);
  return rows.map(toAdminPayout);
}

/** Weeks that have payouts, newest first (for the admin week picker). */
export async function payoutWeeks(): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT DISTINCT period_start FROM payouts ORDER BY period_start DESC LIMIT 52');
  return rows.map((r) => dateText(r.period_start));
}

export async function markPaid(adminId: number, payoutId: number, reference: string): Promise<AdminPayout> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, owner_id, status, net_paise, period_start FROM payouts WHERE id = ? FOR UPDATE', [payoutId]);
    const p = rows[0];
    if (!p) throw new HttpError(404, 'Payout not found', 'payout_not_found');
    if (p.status === 'paid') throw new HttpError(409, 'This payout is already marked as paid.', 'already_paid');
    if (Number(p.net_paise) <= 0) throw new HttpError(409, 'There is nothing to pay for this week.', 'nothing_to_pay');
    await conn.execute("UPDATE payouts SET status = 'paid', paid_at = UTC_TIMESTAMP(), paid_by = ?, bank_reference = ? WHERE id = ?", [adminId, reference, payoutId]);
    await audit(conn, adminId, 'payout_paid', 'payout', payoutId, { reference });
    // Owners may see their own net payout (never the customer prices behind it).
    await notify(conn, Number(p.owner_id), {
      kind: 'payout_paid',
      title: 'Payout sent',
      body: `${formatPaise(Number(p.net_paise))} for the week starting ${dateText(p.period_start)} was sent to your bank. Reference: ${reference}.`,
      link: '/owner/earnings',
    });
  });
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE p.id = ?`, [payoutId]);
  return toAdminPayout(rows[0]);
}

/** CSV for doing the bank transfers (amounts in rupees with 2 decimals). */
export async function payoutsCsv(monday: string): Promise<string> {
  const items = await adminPayouts(monday);
  const cell = (v: string | number) => {
    const s = String(v);
    // Quote, and stop spreadsheet formulas (=, +, -, @ at the start).
    return `"${(/^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const lines = [['Week start', 'Week end', 'Owner', 'Phone', 'Bookings', 'Gross (Rs)', 'Commission (Rs)', 'Razorpay fees (Rs)', 'Damage compensation (Rs)', 'Net payout (Rs)', 'Status', 'Bank reference']];
  for (const p of items) {
    lines.push([p.periodStart, p.periodEnd, p.owner.name ?? '', p.owner.phone, String(p.bookingCount), paiseToRupeesText(p.grossPaise),
      paiseToRupeesText(p.commissionPaise), paiseToRupeesText(p.feesPaise), paiseToRupeesText(p.damagePaise), paiseToRupeesText(p.netPaise), p.status, p.bankReference ?? '']);
  }
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

export async function ownerPayouts(ownerId: number): Promise<OwnerPayout[]> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM payouts WHERE owner_id = ? ORDER BY period_start DESC LIMIT 104', [ownerId]);
  return rows.map(toOwnerPayout);
}

/** Monday job: calculate last week's payouts. */
export async function buildPayoutReport(): Promise<number> {
  const items = await calculateWeek(lastWeekMonday(), null);
  return items.length;
}
