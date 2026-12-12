// Audit history for people: owners see their own spaces, bookings and payouts (Activity page);
// admins with "Manage admins" see everything (Audit log). audit_log rows are never changed or deleted here.
// Owners never get staff names, customer prices, booking amounts or customer details.
import type { RowDataPacket } from 'mysql2/promise';
import { AUDIT_AREAS, auditLabel, type AdminAuditEntry, type AuditArea, type OwnerActivity } from '@elite/shared';
import { pool } from '../../config/db';
import { istToUtc } from '../../utils/time';
import { bookingCode } from '../bookings/service';
import type { AdminAuditQuery, OwnerActivityQuery } from './schema';

const PAGE = 50;
const CSV_MAX = 5000;

const parseMeta = (m: unknown) => (m == null ? null : typeof m === 'string' ? JSON.parse(m) : (m as Record<string, unknown>));

function dateRange(where: string[], params: unknown[], from?: string, to?: string) {
  if (from) {
    where.push('a.created_at >= ?');
    params.push(istToUtc(from, 0));
  }
  if (to) {
    where.push('a.created_at < ?');
    params.push(istToUtc(to, 24 * 60));
  }
}

// ---------------------------------------------------------------- owners

/** Booking steps an owner may see (no amounts are ever shown). */
const OWNER_BOOKING_ACTIONS = [
  'payment_captured', 'owner_booking_approve', 'owner_booking_decline', 'booking_auto_decline',
  'booking_cancel_paid', 'booking_admin_cancel', 'booking_completed',
];
/** Space steps hidden from owners: customer prices are set by Elite Spaces and never shown to them. */
const OWNER_HIDDEN_SPACE_ACTIONS = ['space_prices'];

export async function ownerActivity(ownerId: number, q: OwnerActivityQuery): Promise<{ items: OwnerActivity[]; nextBefore: number | null }> {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (!q.type || q.type === 'space') {
    parts.push(`(a.entity = 'space' AND s.owner_id = ? AND a.action NOT IN (?))`);
    params.push(ownerId, OWNER_HIDDEN_SPACE_ACTIONS);
  }
  if (!q.type || q.type === 'booking') {
    parts.push(`(a.entity = 'booking' AND bs.owner_id = ? AND a.action IN (?))`);
    params.push(ownerId, OWNER_BOOKING_ACTIONS);
  }
  if (!q.type || q.type === 'payout') {
    parts.push(`(a.entity = 'payout' AND p.owner_id = ? AND a.action = 'payout_paid')`);
    params.push(ownerId);
  }
  const where = [`(${parts.join(' OR ')})`];
  if (q.spaceId) {
    where.push('COALESCE(s.id, bs.id) = ?');
    params.push(q.spaceId);
  }
  dateRange(where, params, q.from, q.to);
  if (q.before) {
    where.push('a.id < ?');
    params.push(q.before);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id, a.actor_id, a.action, a.entity, a.created_at, actor.role AS actor_role,
            COALESCE(s.id, bs.id) AS space_id, COALESCE(s.name, bs.name) AS space_name, b.public_id, b.renter_id,
            p.period_start
       FROM audit_log a
       LEFT JOIN users actor ON actor.id = a.actor_id
       LEFT JOIN spaces s ON a.entity = 'space' AND s.id = a.entity_id
       LEFT JOIN bookings b ON a.entity = 'booking' AND b.id = a.entity_id
       LEFT JOIN spaces bs ON bs.id = b.space_id
       LEFT JOIN payouts p ON a.entity = 'payout' AND p.id = a.entity_id
      WHERE ${where.join(' AND ')}
      ORDER BY a.id DESC
      LIMIT ${PAGE + 1}`,
    params,
  );
  const items = rows.slice(0, PAGE).map((r): OwnerActivity => {
    const who: OwnerActivity['who'] =
      r.actor_id === null ? 'system'
      : Number(r.actor_id) === ownerId ? 'you'
      : r.actor_role === 'admin' ? 'team'
      : r.renter_id !== null && Number(r.actor_id) === Number(r.renter_id) ? 'customer'
      : 'team';
    let text = auditLabel(r.action);
    if (r.entity === 'payout' && r.period_start) {
      const d = r.period_start instanceof Date ? r.period_start.toISOString().slice(0, 10) : String(r.period_start).slice(0, 10);
      text = `Payout for the week starting ${d} marked as paid`;
    }
    return {
      id: Number(r.id),
      at: (r.created_at as Date).toISOString(),
      who,
      type: r.entity === 'booking' ? 'booking' : r.entity === 'payout' ? 'payout' : 'space',
      text,
      spaceId: r.space_id === null ? null : Number(r.space_id),
      spaceName: r.space_name ?? null,
      bookingCode: r.public_id ? bookingCode(r.public_id) : null,
    };
  });
  return { items, nextBefore: rows.length > PAGE ? items[items.length - 1].id : null };
}

// ---------------------------------------------------------------- admins

function adminLink(entity: string, id: number | null, publicId: string | null): string | null {
  if (id === null) return null;
  switch (entity) {
    case 'space': return `/admin/studios/${id}`;
    case 'booking': return publicId ? `/admin/bookings/${publicId}` : null;
    case 'talent': return `/admin/talent/${id}`;
    case 'incident': return `/admin/safety/${id}`;
    case 'support_conversation': return `/admin/support/${id}`;
    case 'gig': return `/admin/gigs/${id}`;
    case 'match_request': return `/admin/matches/${id}`;
    case 'payout': case 'payout_week': return '/admin/payouts';
    case 'locality': return '/admin/areas';
    case 'talent_enquiry': return '/admin/enquiries';
    default: return null;
  }
}

async function adminRows(q: AdminAuditQuery, limit: number): Promise<RowDataPacket[]> {
  const where: string[] = ['1 = 1'];
  const params: unknown[] = [];
  if (q.actorId) {
    where.push('a.actor_id = ?');
    params.push(q.actorId);
  }
  if (q.who) {
    const like = `%${q.who.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push('(actor.name LIKE ? OR actor.phone LIKE ?)');
    params.push(like, like);
  }
  if (q.area) {
    where.push('a.entity IN (?)');
    params.push(AUDIT_AREAS[q.area as AuditArea].entities);
  }
  if (q.action) {
    where.push('a.action = ?');
    params.push(q.action);
  }
  if (q.entity) {
    where.push('a.entity = ?');
    params.push(q.entity);
  }
  if (q.entityId) {
    where.push('a.entity_id = ?');
    params.push(q.entityId);
  }
  dateRange(where, params, q.from, q.to);
  if (q.before) {
    where.push('a.id < ?');
    params.push(q.before);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id, a.actor_id, a.action, a.entity, a.entity_id, a.meta, a.created_at,
            actor.name AS actor_name, actor.role AS actor_role, RIGHT(actor.phone, 4) AS actor_last4,
            s.name AS space_name, b.public_id, bs.name AS booking_space, t.stage_name, u.name AS user_name
       FROM audit_log a
       LEFT JOIN users actor ON actor.id = a.actor_id
       LEFT JOIN spaces s ON a.entity = 'space' AND s.id = a.entity_id
       LEFT JOIN bookings b ON a.entity = 'booking' AND b.id = a.entity_id
       LEFT JOIN spaces bs ON bs.id = b.space_id
       LEFT JOIN talent_profiles t ON a.entity = 'talent' AND t.id = a.entity_id
       LEFT JOIN users u ON a.entity = 'user' AND u.id = a.entity_id
      WHERE ${where.join(' AND ')}
      ORDER BY a.id DESC
      LIMIT ${limit}`,
    params,
  );
  return rows;
}

function toEntry(r: RowDataPacket): AdminAuditEntry {
  const entityId = r.entity_id === null ? null : Number(r.entity_id);
  const subject =
    r.entity === 'space' ? r.space_name
    : r.entity === 'booking' && r.public_id ? `${bookingCode(r.public_id)}${r.booking_space ? ` · ${r.booking_space}` : ''}`
    : r.entity === 'talent' ? r.stage_name
    : r.entity === 'user' ? r.user_name
    : null;
  return {
    id: Number(r.id),
    at: (r.created_at as Date).toISOString(),
    actor: r.actor_id === null ? null : { id: Number(r.actor_id), name: r.actor_name ?? null, role: r.actor_role ?? 'deleted', phoneLast4: r.actor_last4 ?? null },
    action: r.action,
    label: auditLabel(r.action),
    entity: r.entity,
    entityId,
    subject: subject ?? (entityId !== null ? `#${entityId}` : null),
    link: adminLink(r.entity, entityId, r.public_id ?? null),
    meta: parseMeta(r.meta),
  };
}

export async function adminAudit(q: AdminAuditQuery): Promise<{ items: AdminAuditEntry[]; nextBefore: number | null }> {
  const rows = await adminRows(q, PAGE + 1);
  const items = rows.slice(0, PAGE).map(toEntry);
  return { items, nextBefore: rows.length > PAGE ? items[items.length - 1].id : null };
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Quote, and stop spreadsheet formulas (=, +, -, @) from running.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** CSV of the filtered Audit log (newest first, at most 5,000 rows). Times in India time. */
export async function adminAuditCsv(q: AdminAuditQuery): Promise<string> {
  const rows = (await adminRows(q, CSV_MAX)).map(toEntry);
  const ist = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().replace('T', ' ').slice(0, 19);
  const header = ['Time (IST)', 'Who', 'Role', 'Action', 'Item', 'Item id', 'Details'];
  const lines = rows.map((e) =>
    [ist(e.at), e.actor?.name ?? (e.actor ? 'Unnamed' : 'System'), e.actor?.role ?? '', e.label, e.subject ?? '', e.entityId ?? '', e.meta ? JSON.stringify(e.meta) : '']
      .map(csvCell).join(','),
  );
  return [header.map(csvCell).join(','), ...lines].join('\r\n');
}
