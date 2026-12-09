// Business logic for owners. Keep SQL here, not in routes.
// Every query is scoped to the signed-in owner (owner_id = ?); another owner's space is a 404.
import crypto from 'node:crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { AvailabilityBlock, OwnerBooking, OwnerSpace } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { signAccessToken } from '../auth/service';
import { BOOKING_COLUMNS, toView } from '../bookings/service';
import { ACTIVE_BOOKING_SQL, buildSpaceDetail, DETAIL_COLUMNS } from '../spaces/service';
import { assertActiveLocality } from '../localities/service';
import type {
  BlockBody,
  EquipmentBody,
  HoursBody,
  OwnerBookingsQuery,
  PhotosBody,
  RulesBody,
  SpaceCreateBody,
  SpaceUpdateBody,
} from './schema';

const notFound = () => new HttpError(404, 'Space not found', 'space_not_found');

/**
 * Who is acting and which spaces they may touch.
 * Owners: { actorId: me, ownerId: me } (only their spaces). Admins: { actorId: me, ownerId: null } (any space).
 */
export interface SpaceScope {
  actorId: number;
  ownerId: number | null;
}
export const ownerScope = (userId: number): SpaceScope => ({ actorId: userId, ownerId: userId });

// ---------------------------------------------------------------- onboarding

/** A renter becomes an owner. Returns a fresh access token carrying the new role. */
export async function onboard(userId: number, name: string) {
  const role = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT role FROM users WHERE id = ? FOR UPDATE', [userId]);
    const current = rows[0]?.role;
    if (!current) throw new HttpError(401, 'Sign in required', 'unauthorized');
    if (current === 'admin') throw new HttpError(409, 'Admins cannot become owners', 'admin_cannot_onboard');
    await conn.execute("UPDATE users SET name = ?, role = 'owner' WHERE id = ?", [name, userId]);
    if (current !== 'owner') await audit(conn, userId, 'owner_onboard', 'user', userId, { previous_role: current });
    return 'owner' as const;
  });
  return { ...signAccessToken(userId, role), user: { id: userId, role } };
}

// ---------------------------------------------------------------- spaces

async function toOwnerSpace(row: RowDataPacket): Promise<OwnerSpace> {
  return {
    ...(await buildSpaceDetail(row)),
    status: row.status,
    reviewNote: row.review_note,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

/** Locks (inside a transaction) or just reads a space within the scope; 404 if it is outside it. */
export async function scopedSpace(db: PoolConnection | typeof pool, scope: SpaceScope, spaceId: number, lock = false): Promise<RowDataPacket> {
  const ownerFilter = scope.ownerId === null ? '' : ' AND s.owner_id = ?';
  const params = scope.ownerId === null ? [spaceId] : [spaceId, scope.ownerId];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE s.id = ?${ownerFilter}${lock ? ' FOR UPDATE' : ''}`,
    params,
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

export async function listSpaces(ownerId: number): Promise<OwnerSpace[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE s.owner_id = ? ORDER BY s.created_at DESC, s.id DESC`,
    [ownerId],
  );
  return Promise.all(rows.map(toOwnerSpace));
}

export async function getSpace(scope: SpaceScope, spaceId: number): Promise<OwnerSpace> {
  return toOwnerSpace(await scopedSpace(pool, scope, spaceId));
}

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150)
    .replace(/-+$/g, '');
  return base || 'space';
}

/** Field name in the API -> column in `spaces`. Only these can be written. */
const COLUMNS: Record<keyof SpaceUpdateBody, string> = {
  name: 'name',
  description: 'description',
  spaceType: 'space_type',
  city: 'city',
  locality: 'locality',
  address: 'address',
  lat: 'lat',
  lng: 'lng',
  pricePerHourPaise: 'price_per_hour_paise',
  minBookingMinutes: 'min_booking_minutes',
  bufferMinutes: 'buffer_minutes',
  instantBook: 'instant_book',
  cancellationPolicy: 'cancellation_policy',
};

/** Creates a draft for ownerId. actorId is who did it (the owner, or an admin acting for them). */
export async function createSpace(ownerId: number, input: SpaceCreateBody, actorId = ownerId): Promise<number> {
  return withTransaction(async (conn) => {
    await assertActiveLocality(conn, input.locality, input.city);
    const base = slugify(input.name);
    const [taken] = await conn.query<RowDataPacket[]>('SELECT 1 FROM spaces WHERE slug = ?', [base]);
    const slug = taken[0] ? `${base}-${crypto.randomBytes(3).toString('hex')}` : base;
    const keys = Object.keys(COLUMNS) as (keyof SpaceCreateBody)[];
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO spaces (owner_id, slug, status, ${keys.map((k) => COLUMNS[k]).join(', ')})
       VALUES (?, ?, 'draft', ${keys.map(() => '?').join(', ')})`,
      [ownerId, slug, ...keys.map((k) => input[k])],
    );
    await audit(conn, actorId, 'space_create', 'space', res.insertId, { slug, owner_id: ownerId });
    return res.insertId;
  });
}

/** Edits apply immediately, also to live (verified) listings; every change is recorded in audit_log. */
export async function updateSpace(scope: SpaceScope, spaceId: number, patch: SpaceUpdateBody): Promise<void> {
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    if (patch.locality !== undefined || patch.city !== undefined) {
      // The (possibly new) area must be an active area of the (possibly new) city.
      const [[current]] = await conn.query<RowDataPacket[]>('SELECT locality, city FROM spaces WHERE id = ?', [spaceId]);
      await assertActiveLocality(conn, patch.locality ?? current.locality, patch.city ?? current.city);
    }
    const keys = Object.keys(patch) as (keyof SpaceUpdateBody)[];
    await conn.execute(`UPDATE spaces SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => patch[k] ?? null),
      spaceId,
    ]);
    await audit(conn, scope.actorId, 'space_update', 'space', spaceId, { fields: keys });
  });
}

/** Replaces one child list (hours, photos, equipment, rules) in a single transaction. */
async function replaceList(
  scope: SpaceScope,
  spaceId: number,
  action: string,
  table: 'availability_rules' | 'space_photos' | 'equipment' | 'space_rules',
  columns: string[],
  rows: unknown[][],
): Promise<void> {
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    await conn.execute(`DELETE FROM ${table} WHERE space_id = ?`, [spaceId]);
    if (rows.length > 0) {
      await conn.query(`INSERT INTO ${table} (space_id, ${columns.join(', ')}) VALUES ?`, [rows.map((r) => [spaceId, ...r])]);
    }
    await audit(conn, scope.actorId, action, 'space', spaceId, { count: rows.length });
  });
}

export const replaceHours = (scope: SpaceScope, spaceId: number, { hours }: HoursBody) =>
  replaceList(scope, spaceId, 'space_hours', 'availability_rules', ['weekday', 'open_time', 'close_time'],
    hours.map((h) => [h.weekday, h.open, h.close]));

export const replacePhotos = (scope: SpaceScope, spaceId: number, { photos }: PhotosBody) =>
  replaceList(scope, spaceId, 'space_photos', 'space_photos', ['url', 'sort_order'], photos.map((p, i) => [p.url, i]));

export const replaceEquipment = (scope: SpaceScope, spaceId: number, { equipment }: EquipmentBody) =>
  replaceList(scope, spaceId, 'space_equipment', 'equipment', ['name', 'quantity'], equipment.map((e) => [e.name, e.quantity]));

export const replaceRules = (scope: SpaceScope, spaceId: number, { rules }: RulesBody) =>
  replaceList(scope, spaceId, 'space_rules', 'space_rules', ['rule_text'], rules.map((r) => [r]));

/** Throws 400 listing_incomplete naming what is missing. Used for submit (owners) and publish (admins). */
export async function assertComplete(conn: PoolConnection, s: RowDataPacket): Promise<void> {
  const spaceId = Number(s.id);
  const [[counts]] = await conn.query<RowDataPacket[]>(
    `SELECT (SELECT COUNT(*) FROM space_photos WHERE space_id = ?) AS photos,
            (SELECT COUNT(*) FROM availability_rules WHERE space_id = ?) AS hours`,
    [spaceId, spaceId],
  );
  const missing: string[] = [];
  if (!s.description || !String(s.description).trim()) missing.push('description');
  if (!s.address) missing.push('address');
  if (Number(counts.photos) < 1) missing.push('at least one photo');
  if (Number(counts.hours) < 1) missing.push('opening hours');
  if (missing.length) throw new HttpError(400, `Add ${missing.join(', ')} first`, 'listing_incomplete');
}

/** Draft -> pending_review, only when the listing is complete. */
export async function submitForReview(scope: SpaceScope, spaceId: number): Promise<void> {
  await withTransaction(async (conn) => {
    const s = await scopedSpace(conn, scope, spaceId, true);
    if (s.status !== 'draft') throw new HttpError(409, 'Only a draft can be submitted for review', 'not_draft');
    await assertComplete(conn, s);
    await conn.execute("UPDATE spaces SET status = 'pending_review', review_note = NULL WHERE id = ?", [spaceId]);
    await audit(conn, scope.actorId, 'space_submit', 'space', spaceId);
  });
}

// ---------------------------------------------------------------- blocks

function toBlock(r: RowDataPacket): AvailabilityBlock {
  return {
    id: Number(r.id),
    spaceId: Number(r.space_id),
    startsAt: (r.starts_at as Date).toISOString(),
    endsAt: (r.ends_at as Date).toISOString(),
    reason: r.reason,
  };
}

/**
 * Blocks time off. Locks the space row like createHold does, so a block and a hold for the
 * same space cannot slip past each other; refuses if any active booking overlaps.
 */
export async function createBlock(scope: SpaceScope, spaceId: number, body: BlockBody): Promise<AvailabilityBlock> {
  const id = await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [clash] = await conn.query<RowDataPacket[]>(
      `SELECT 1 FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
        WHERE bs.space_id = ? AND bs.slot_start < ? AND bs.slot_start + INTERVAL 30 MINUTE > ? AND ${ACTIVE_BOOKING_SQL}
        LIMIT 1`,
      [spaceId, body.endsAt, body.startsAt],
    );
    if (clash[0]) throw new HttpError(409, 'There is a booking in that time', 'overlaps_booking');
    const [res] = await conn.execute<ResultSetHeader>(
      'INSERT INTO availability_blocks (space_id, starts_at, ends_at, reason) VALUES (?, ?, ?, ?)',
      [spaceId, body.startsAt, body.endsAt, body.reason ?? null],
    );
    await audit(conn, scope.actorId, 'block_create', 'space', spaceId, { block_id: res.insertId });
    return res.insertId;
  });
  const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM availability_blocks WHERE id = ?', [id]);
  return toBlock(rows[0]);
}

/** Current and future blocks of one of my spaces. */
export async function listBlocks(scope: SpaceScope, spaceId: number): Promise<AvailabilityBlock[]> {
  await scopedSpace(pool, scope, spaceId);
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM availability_blocks WHERE space_id = ? AND ends_at > UTC_TIMESTAMP() ORDER BY starts_at',
    [spaceId],
  );
  return rows.map(toBlock);
}

export async function deleteBlock(scope: SpaceScope, spaceId: number, blockId: number): Promise<void> {
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [res] = await conn.execute<ResultSetHeader>('DELETE FROM availability_blocks WHERE id = ? AND space_id = ?', [blockId, spaceId]);
    if (res.affectedRows === 0) throw new HttpError(404, 'Block not found', 'block_not_found');
    await audit(conn, scope.actorId, 'block_delete', 'space', spaceId, { block_id: blockId });
  });
}

// ---------------------------------------------------------------- bookings (calendar)

/** Bookings on my spaces in a time range. Renter phone is withheld until payments confirm bookings. */
export async function listBookings(ownerId: number, q: OwnerBookingsQuery): Promise<OwnerBooking[]> {
  const params: unknown[] = [ownerId, q.to, q.from];
  let spaceFilter = '';
  if (q.spaceId) {
    spaceFilter = 'AND b.space_id = ?';
    params.push(q.spaceId);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${BOOKING_COLUMNS}, u.name AS renter_name
       FROM bookings b
       JOIN spaces s ON s.id = b.space_id
       JOIN users u ON u.id = b.renter_id
      WHERE s.owner_id = ? AND b.starts_at < ? AND b.ends_at > ? ${spaceFilter}
      ORDER BY b.starts_at
      LIMIT 500`,
    params,
  );
  return rows.map((r) => ({ ...toView(r), renter: { name: r.renter_name } }));
}
