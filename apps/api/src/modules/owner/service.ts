// Business logic for owners. Keep SQL here, not in routes.
// Every query is scoped to the signed-in owner (owner_id = ?); another owner's space is a 404.
import crypto from 'node:crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MAX_OWNER_NOTES_PER_DAY,
  OWNER_TERMS_VERSION,
  DAMAGE_REPORT_HOURS,
  PRICING_TERMS_VERSION,
  type SpaceReviewEntry,
  PRICE_SLOTS,
  REQUIRED_PRICE_SLOTS,
  type OwnerRate,
  OWNER_RESPONSE_BEFORE_START_HOURS,
  OWNER_RESPONSE_HOURS,
  type AvailabilityBlock,
  type OwnerBooking,
  type OwnerSpace,
  type OwnerDashboardSummary,
  type SpaceType,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findSensitiveInfo, SENSITIVE_MESSAGE } from '../../utils/sensitiveInfo';
import { findContactInfo } from '../../utils/contactFilter';
import { upcomingBookingCount } from './closing';
import { signAccessToken } from '../auth/service';
import { BOOKING_COLUMNS, toView } from '../bookings/service';
import { ACTIVE_BOOKING_SQL, buildSpaceDetail, DETAIL_COLUMNS, parseActivities } from '../spaces/service';
import { assertActiveLocality } from '../localities/service';
import { notifyBooking, notifySpace } from '../notifications/service';
import type {
  OwnerRatesBody,
  BlockBody,
  EquipmentBody,
  HoursBody,
  OwnerBookingsQuery,
  OwnerBookingTab,
  RulesBody,
  OwnerSpaceCreateBody,
  OwnerSpaceUpdateBody,
  SpaceCreateBody,
  SpaceUpdateBody,
} from './schema';
import { ownerView as propertyOwnerView, sendWithSpace } from '../propertyVerification/service';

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

/** Owners never see the price: Elite Spaces sets what customers pay. */
async function toOwnerSpace(row: RowDataPacket): Promise<OwnerSpace> {
  const { pricePerHourPaise: _price, fromPricePerHourPaise: _from, prices: _prices, depositPaise: _deposit, ...detail } = await buildSpaceDetail(row);
  return {
    ...detail,
    ownerRates: await ownerRates(pool, Number(row.id)),
    ownerTermsAccepted: row.owner_terms_version === OWNER_TERMS_VERSION,
    propertyVerification: await propertyOwnerView(pool, Number(row.id)),
    pricingTermsAccepted: row.pricing_terms_version === PRICING_TERMS_VERSION,
    reviewHistory: await reviewHistory(pool, Number(row.id)),
    closeRequest: row.close_requested_at
      ? { reason: row.close_reason, note: row.close_note ?? null, requestedAt: (row.close_requested_at as Date).toISOString(), approvedAt: row.close_approved_at ? (row.close_approved_at as Date).toISOString() : null }
      : null,
    upcomingBookings: await upcomingBookingCount(pool, Number(row.id)),
    status: row.status,
    accessNote: row.access_note ?? null,
    reviewNote: row.review_note,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

/** A closed space is frozen: nobody (owner or admin) can change it. Its records stay readable. */
export function assertNotClosed(space: RowDataPacket | { status?: unknown }): void {
  if (space.status === 'closed') throw new HttpError(409, 'This space is closed. It can no longer be changed.', 'space_closed');
}

/**
 * Locks (lock = true, for every change) or just reads a space within the scope; 404 if it is outside it.
 * Every change locks the space, so a locked read of a closed space is refused here (space_closed).
 */
export async function scopedSpace(db: PoolConnection | typeof pool, scope: SpaceScope, spaceId: number, lock = false): Promise<RowDataPacket> {
  const ownerFilter = scope.ownerId === null ? '' : ' AND s.owner_id = ?';
  const params = scope.ownerId === null ? [spaceId] : [spaceId, scope.ownerId];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE s.id = ?${ownerFilter}${lock ? ' FOR UPDATE' : ''}`,
    params,
  );
  if (!rows[0]) throw notFound();
  if (lock) assertNotClosed(rows[0]);
  return rows[0];
}

/**
 * Owners change a space only while it is a draft (new, or sent back by our team). Once it is sent for review or
 * live, changes go through our team ("Messages with our team"); admins can still edit. Closed: nobody (scopedSpace).
 */
export function assertOwnerCanEdit(scope: SpaceScope, space: RowDataPacket): void {
  if (scope.ownerId !== null && space.status !== 'draft') {
    throw new HttpError(
      409,
      'Your space is with our team or live, so it cannot be changed here. Write to our team in Messages with our team and we will make the change.',
      'space_locked',
    );
  }
}

/** Locks a space for a change to its listing (details, hours, rates, photos, equipment, rules). */
export async function editableSpace(conn: PoolConnection, scope: SpaceScope, spaceId: number): Promise<RowDataPacket> {
  const space = await scopedSpace(conn, scope, spaceId, true);
  assertOwnerCanEdit(scope, space);
  return space;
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
  accessNote: 'access_note',
  spaceType: 'space_type',
  activities: 'activities',
  areaSqft: 'area_sqft',
  capacity: 'capacity',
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

/**
 * Main activity (space_type) and the ticked activities, kept consistent: the list always contains the main one.
 * - activities sent: main = spaceType if sent, else the current main if still ticked, else the first ticked.
 * - only spaceType sent (older clients): it replaces the current main activity in the list.
 */
function activityColumns(spaceType: SpaceType | undefined, activities: SpaceType[] | undefined, current?: { spaceType: SpaceType; activities: SpaceType[] }) {
  if (activities?.length) {
    const main = spaceType ?? (current && activities.includes(current.spaceType) ? current.spaceType : activities[0]!);
    return { spaceType: main, activities: activities.includes(main) ? activities : [main, ...activities] };
  }
  if (spaceType) {
    const rest = (current?.activities ?? []).filter((a) => a !== current?.spaceType && a !== spaceType);
    return { spaceType, activities: [spaceType, ...rest] };
  }
  throw new HttpError(400, 'Tick at least one activity', 'activity_required');
}
const setValue = (list: SpaceType[]) => list.join(',');

/** Creates a draft for ownerId. actorId is who did it (the owner, or an admin acting for them). */
/** The "Key and entry" note must not carry contact details: all contact goes through Elite Spaces. */
function assertAccessNoteClean(note: string | null | undefined): void {
  const found = findContactInfo(note);
  if (found) {
    throw new HttpError(400, `Please remove ${found} from Key and entry. Customers contact us, and we contact you.`, 'contact_info');
  }
}

export async function createSpace(ownerId: number, input: SpaceCreateBody | OwnerSpaceCreateBody, actorId = ownerId): Promise<number> {
  assertAccessNoteClean(input.accessNote);
  // Owners set neither the price (0 until an admin sets customer prices) nor the cancellation policy (standard: moderate).
  const values = {
    ...input,
    ...activityColumns(input.spaceType, input.activities),
    pricePerHourPaise: 'pricePerHourPaise' in input ? input.pricePerHourPaise : 0,
    cancellationPolicy: 'cancellationPolicy' in input ? input.cancellationPolicy : 'moderate',
    // Owners do not set the shortest booking either: new spaces start at 1 hour.
    minBookingMinutes: 'minBookingMinutes' in input ? input.minBookingMinutes : 60,
  };
  return withTransaction(async (conn) => {
    await assertActiveLocality(conn, input.locality, input.city);
    const base = slugify(input.name);
    const [taken] = await conn.query<RowDataPacket[]>('SELECT 1 FROM spaces WHERE slug = ?', [base]);
    const slug = taken[0] ? `${base}-${crypto.randomBytes(3).toString('hex')}` : base;
    const keys = Object.keys(COLUMNS) as (keyof SpaceCreateBody)[];
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO spaces (owner_id, slug, status, ${keys.map((k) => COLUMNS[k]).join(', ')})
       VALUES (?, ?, 'draft', ${keys.map(() => '?').join(', ')})`,
      [ownerId, slug, ...keys.map((k) => (k === 'activities' ? setValue(values.activities) : values[k]))],
    );
    await audit(conn, actorId, 'space_create', 'space', res.insertId, { slug, owner_id: ownerId });
    if ('acceptTerms' in input && input.acceptTerms) await recordTerms(conn, res.insertId);
    return res.insertId;
  });
}

/** Edits apply immediately, also to live (verified) listings; every change is recorded in audit_log. */
export async function updateSpace(scope: SpaceScope, spaceId: number, patch: SpaceUpdateBody | OwnerSpaceUpdateBody): Promise<void> {
  assertAccessNoteClean(patch.accessNote);
  await withTransaction(async (conn) => {
    await editableSpace(conn, scope, spaceId);
    if (patch.locality !== undefined || patch.city !== undefined) {
      // The (possibly new) area must be an active area of the (possibly new) city.
      const [[current]] = await conn.query<RowDataPacket[]>('SELECT locality, city FROM spaces WHERE id = ?', [spaceId]);
      await assertActiveLocality(conn, patch.locality ?? current.locality, patch.city ?? current.city);
    }
    const { acceptTerms, ...fields } = patch as SpaceUpdateBody & { acceptTerms?: true };
    if (fields.spaceType !== undefined || fields.activities !== undefined) {
      const [[cur]] = await conn.query<RowDataPacket[]>('SELECT space_type, activities FROM spaces WHERE id = ?', [spaceId]);
      const current = { spaceType: cur.space_type as SpaceType, activities: parseActivities(cur.activities, cur.space_type) };
      Object.assign(fields, activityColumns(fields.spaceType, fields.activities, current));
    }
    const keys = Object.keys(fields) as (keyof SpaceUpdateBody)[];
    const values = fields as SpaceUpdateBody;
    if (keys.length) {
      await conn.execute(`UPDATE spaces SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`, [
        ...keys.map((k) => (k === 'activities' ? setValue(values.activities!) : values[k] ?? null)),
        spaceId,
      ]);
    }
    if (acceptTerms) await recordTerms(conn, spaceId);
    await audit(conn, scope.actorId, 'space_update', 'space', spaceId, { fields: keys });
  });
}

/** Replaces one child list (hours, photos, equipment, rules) in a single transaction. */
async function replaceList(
  scope: SpaceScope,
  spaceId: number,
  action: string,
  table: 'availability_rules' | 'equipment' | 'space_rules',
  columns: string[],
  rows: unknown[][],
): Promise<void> {
  await withTransaction(async (conn) => {
    await editableSpace(conn, scope, spaceId);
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

export const replaceEquipment = (scope: SpaceScope, spaceId: number, { equipment }: EquipmentBody) =>
  replaceList(scope, spaceId, 'space_equipment', 'equipment', ['name', 'quantity'], equipment.map((e) => [e.name, e.quantity]));

export const replaceRules = (scope: SpaceScope, spaceId: number, { rules }: RulesBody) =>
  replaceList(scope, spaceId, 'space_rules', 'space_rules', ['rule_text'], rules.map((r) => [r]));

/** The owner accepted the current space owner terms (Cleaning & readiness). */
async function recordTerms(conn: PoolConnection, spaceId: number): Promise<void> {
  await conn.execute('UPDATE spaces SET owner_terms_version = ?, owner_terms_accepted_at = UTC_TIMESTAMP() WHERE id = ?', [OWNER_TERMS_VERSION, spaceId]);
}

// ---------------------------------------------------------------- review conversation

type Db = PoolConnection | typeof pool;

/** The review conversation for a space, oldest first. Owners see "team", never the staff member. */
export async function reviewHistory(db: Db, spaceId: number): Promise<SpaceReviewEntry[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    'SELECT id, author_role, kind, reasons, body, created_at FROM space_review_notes WHERE space_id = ? ORDER BY id LIMIT 200',
    [spaceId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    by: r.author_role === 'admin' ? 'team' : r.author_role,
    kind: r.kind,
    reasons: (typeof r.reasons === 'string' ? JSON.parse(r.reasons) : r.reasons) ?? [],
    text: r.body ?? null,
    createdAt: (r.created_at as Date).toISOString(),
  }));
}

/** Adds a step to the review conversation (inside the caller's transaction). */
export async function addReviewEntry(
  conn: PoolConnection,
  e: { spaceId: number; authorId: number | null; role: 'owner' | 'admin' | 'system'; kind: SpaceReviewEntry['kind']; reasons?: string[]; text?: string | null },
): Promise<void> {
  await conn.execute('INSERT INTO space_review_notes (space_id, author_id, author_role, kind, reasons, body) VALUES (?, ?, ?, ?, ?, ?)', [
    e.spaceId, e.authorId, e.role, e.kind, e.reasons?.length ? JSON.stringify(e.reasons) : null, e.text ?? null,
  ]);
}

function assertNoSecrets(text: string | undefined) {
  if (text && findSensitiveInfo(text)) throw new HttpError(400, SENSITIVE_MESSAGE, 'sensitive_info');
}

/** The owner writes a note to our team about a space (e.g. replying to a send-back). Limited per day. */
export async function addOwnerNote(scope: SpaceScope, spaceId: number, note: string): Promise<void> {
  assertNoSecrets(note);
  await withTransaction(async (conn) => {
    await scopedSpace(conn, scope, spaceId, true);
    const [[count]] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM space_review_notes WHERE space_id = ? AND author_role = 'owner' AND kind = 'note' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY",
      [spaceId],
    );
    if (Number(count.n) >= MAX_OWNER_NOTES_PER_DAY) throw new HttpError(429, 'You have sent many notes today. Please wait for our reply.', 'too_many_notes');
    await addReviewEntry(conn, { spaceId, authorId: scope.actorId, role: scope.ownerId === null ? 'admin' : 'owner', kind: 'note', text: note });
    await audit(conn, scope.actorId, 'space_note', 'space', spaceId);
    if (scope.ownerId !== null) await notifySpace(conn, spaceId, 'owner_note', note);
  });
}

// ---------------------------------------------------------------- owner expected rates

/** What the owner expects to earn per slot (only the owner and admins ever see this). */
export async function ownerRates(db: PoolConnection | typeof pool, spaceId: number): Promise<OwnerRate[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    'SELECT slot, expected_paise, max_discount_percent FROM space_owner_rates WHERE space_id = ? ORDER BY FIELD(slot, ?)',
    [spaceId, PRICE_SLOTS],
  );
  return rows.map((r) => ({ slot: r.slot, expectedPaise: Number(r.expected_paise), maxDiscountPercent: Number(r.max_discount_percent) }));
}

/** Replaces the owner's expected rates (slots left out are removed). Audited without the amounts. */
export async function replaceOwnerRates(scope: SpaceScope, spaceId: number, { rates }: OwnerRatesBody): Promise<void> {
  await withTransaction(async (conn) => {
    await editableSpace(conn, scope, spaceId);
    await conn.execute('DELETE FROM space_owner_rates WHERE space_id = ?', [spaceId]);
    if (rates.length) {
      await conn.query('INSERT INTO space_owner_rates (space_id, slot, expected_paise, max_discount_percent) VALUES ?', [
        rates.map((r) => [spaceId, r.slot, r.expectedPaise, r.maxDiscountPercent]),
      ]);
    }
    await conn.execute('UPDATE spaces SET pricing_terms_version = ?, pricing_terms_accepted_at = UTC_TIMESTAMP() WHERE id = ?', [PRICING_TERMS_VERSION, spaceId]);
    await audit(conn, scope.actorId, 'space_owner_rates', 'space', spaceId, { slots: rates.map((r) => r.slot), pricingTerms: PRICING_TERMS_VERSION });
  });
}

/**
 * Throws 400 listing_incomplete naming what is missing. Used for submit (owners: no price needed, Elite Spaces
 * sets it during review) and publish (admins: the price must be set).
 */
export async function assertComplete(conn: PoolConnection, s: RowDataPacket, requirePrice = true): Promise<void> {
  const spaceId = Number(s.id);
  const [[counts]] = await conn.query<RowDataPacket[]>(
    `SELECT (SELECT COUNT(*) FROM space_photos WHERE space_id = ?) AS photos,
            (SELECT COUNT(*) FROM availability_rules WHERE space_id = ?) AS hours`,
    [spaceId, spaceId],
  );
  const missing: string[] = [];
  if (!s.description || !String(s.description).trim()) missing.push('description');
  if (!s.address) missing.push('address');
  if (!s.access_note || !String(s.access_note).trim()) missing.push('how customers get the key (Key and entry)');
  if (!s.area_sqft) missing.push('the area in sq ft');
  if (!s.capacity) missing.push('how many people it seats');
  if (Number(counts.photos) < 1) missing.push('at least one photo');
  if (Number(counts.hours) < 1) missing.push('opening hours');
  if (requirePrice && Number(s.price_per_hour_paise) <= 0) missing.push('customer prices by time');
  if (missing.length) throw new HttpError(400, `Add ${missing.join(', ')} first`, 'listing_incomplete');
}

/**
 * Draft -> pending_review (with the BG team), only when the listing is complete. The owner may add a note for our team.
 * Admins can send a draft they created on an owner's behalf (no expected rates or owner documents needed then).
 * Owners also send their verification documents here (same transaction): they stay changeable until this moment and
 * are locked afterwards. Already sent or verified documents are left as they are.
 */
export async function submitForReview(scope: SpaceScope, spaceId: number, note?: string, acceptedTerms = false, declaration = false): Promise<void> {
  assertNoSecrets(note);
  await withTransaction(async (conn) => {
    const s = await scopedSpace(conn, scope, spaceId, true);
    if (s.status !== 'draft') throw new HttpError(409, 'Only a draft can be submitted for review', 'not_draft');
    await assertComplete(conn, s, false);
    // Owners state what they expect to earn (at least morning, afternoon and evening) so we can price the studio.
    const have = new Set((await ownerRates(conn, spaceId)).map((r) => r.slot));
    const missing = REQUIRED_PRICE_SLOTS.filter((slot) => !have.has(slot));
    if (scope.ownerId !== null && missing.length) {
      throw new HttpError(400, `Add your expected rates for ${missing.join(', ')} first`, 'rates_missing');
    }
    if (scope.ownerId !== null && s.pricing_terms_version !== PRICING_TERMS_VERSION) {
      throw new HttpError(400, 'Please accept the Pricing & offers terms in Your expected rates and save them first.', 'pricing_terms_not_accepted');
    }
    if (scope.ownerId !== null) await sendWithSpace(conn, scope.actorId, spaceId, declaration);
    await conn.execute("UPDATE spaces SET status = 'pending_review', review_note = NULL WHERE id = ?", [spaceId]);
    const [[before]] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM space_review_notes WHERE space_id = ? AND kind = 'sent_back'",
      [spaceId],
    );
    if (acceptedTerms) await recordTerms(conn, spaceId);
    if (scope.ownerId !== null && !acceptedTerms && s.owner_terms_version !== OWNER_TERMS_VERSION) {
      throw new HttpError(400, 'Please accept the space owner terms in Details first.', 'terms_not_accepted');
    }
    await addReviewEntry(conn, { spaceId, authorId: scope.actorId, role: scope.ownerId === null ? 'admin' : 'owner', kind: 'submitted', text: note ?? null });
    await audit(conn, scope.actorId, 'space_submit', 'space', spaceId);
    await notifySpace(conn, spaceId, Number(before.n) > 0 ? 'resubmitted' : 'submitted', note);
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

// ---------------------------------------------------------------- bookings

const OWNER_BOOKING_SELECT = `
  SELECT ${BOOKING_COLUMNS}, b.owner_respond_by, b.cancelled_by, b.cancel_reason, b.refund_due,
         u.name AS renter_name, u.deleted_at AS renter_deleted
    FROM bookings b
    JOIN spaces s ON s.id = b.space_id
    JOIN users u ON u.id = b.renter_id`;

/** Owners get no amounts and no contact details: only the customer's first name and the booking code. */
function toOwnerBooking(r: RowDataPacket): OwnerBooking {
  const { amountPaise: _amount, refund: _refund, depositPaise: _deposit, deposit: _dep, damageClaimId: _claim, canAddCheckinPhotos: _checkin, ...view } = toView(r);
  const claim = r.damage_json ? ((typeof r.damage_json === 'string' ? JSON.parse(r.damage_json) : r.damage_json) as { id: number }) : null;
  const firstName = r.renter_deleted ? null : (String(r.renter_name ?? '').trim().split(/\s+/)[0] || null);
  return {
    ...view,
    renter: { firstName },
    respondBy: view.status === 'awaiting_owner' && r.owner_respond_by ? (r.owner_respond_by as Date).toISOString() : null,
    cancelledBy: r.cancelled_by ?? null,
    cancelReason: r.cancel_reason ?? null,
    refundDue: Boolean(r.refund_due),
    ownerDamageClaimId: claim ? Number(claim.id) : null,
    canReportDamage:
      !claim && (view.status === 'completed' || view.status === 'confirmed') &&
      Date.now() >= (r.ends_at as Date).getTime() && Date.now() <= (r.ends_at as Date).getTime() + DAMAGE_REPORT_HOURS * 3_600_000,
  };
}

/** Bookings on my spaces in a time range (calendar). */
export async function listBookings(ownerId: number, q: OwnerBookingsQuery): Promise<OwnerBooking[]> {
  const params: unknown[] = [ownerId, q.to, q.from];
  let spaceFilter = '';
  if (q.spaceId) {
    spaceFilter = 'AND b.space_id = ?';
    params.push(q.spaceId);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `${OWNER_BOOKING_SELECT}
      WHERE s.owner_id = ? AND b.starts_at < ? AND b.ends_at > ? ${spaceFilter}
        AND NOT (b.status = 'held' AND b.hold_expires_at <= UTC_TIMESTAMP())
      ORDER BY b.starts_at
      LIMIT 500`,
    params,
  );
  return rows.map(toOwnerBooking);
}

const TAB_SQL: Record<OwnerBookingTab, { where: string; order: string }> = {
  // New booking requests, and confirmed bookings whose customer asks to move them (reschedule requests).
  requests: {
    where: "(b.status = 'awaiting_owner' OR (b.status = 'confirmed' AND EXISTS (SELECT 1 FROM booking_reschedules rr WHERE rr.booking_id = b.id AND rr.status = 'pending')))",
    order: 'COALESCE(b.owner_respond_by, b.starts_at) ASC',
  },
  upcoming: { where: "b.status = 'confirmed' AND b.ends_at > UTC_TIMESTAMP()", order: 'b.starts_at ASC' },
  past: { where: "(b.status IN ('completed', 'no_show') OR (b.status = 'confirmed' AND b.ends_at <= UTC_TIMESTAMP()))", order: 'b.starts_at DESC' },
  cancelled: { where: "(b.status IN ('cancelled', 'refunded') AND b.cancel_reason <> 'hold_expired')", order: 'b.starts_at DESC' },
};

/** Bookings page tabs: requests, upcoming, past, cancelled. */
export async function listBookingsTab(ownerId: number, tab: OwnerBookingTab): Promise<OwnerBooking[]> {
  const t = TAB_SQL[tab];
  const [rows] = await pool.query<RowDataPacket[]>(
    `${OWNER_BOOKING_SELECT} WHERE s.owner_id = ? AND ${t.where} ORDER BY ${t.order} LIMIT 200`,
    [ownerId],
  );
  return rows.map(toOwnerBooking);
}

/** Overview: requests waiting, today's bookings (India time), the next 7 days and each studio's status. */
export async function summary(ownerId: number): Promise<OwnerDashboardSummary> {
  const requests = await listBookingsTab(ownerId, 'requests');
  const [today] = await pool.query<RowDataPacket[]>(
    `${OWNER_BOOKING_SELECT}
      WHERE s.owner_id = ? AND b.status IN ('confirmed', 'completed')
        AND DATE(CONVERT_TZ(b.starts_at, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
      ORDER BY b.starts_at`,
    [ownerId],
  );
  const [[week]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM bookings b JOIN spaces s ON s.id = b.space_id
      WHERE s.owner_id = ? AND b.status = 'confirmed' AND b.starts_at > UTC_TIMESTAMP() AND b.starts_at <= UTC_TIMESTAMP() + INTERVAL 7 DAY`,
    [ownerId],
  );
  const [studios] = await pool.query<RowDataPacket[]>(
    'SELECT id, name, status, instant_book, review_note FROM spaces WHERE owner_id = ? ORDER BY name',
    [ownerId],
  );
  return {
    requests,
    today: today.map(toOwnerBooking),
    next7Days: Number(week.n),
    studios: studios.map((r) => ({ id: Number(r.id), name: r.name, status: r.status, instantBook: Boolean(r.instant_book), reviewNote: r.review_note ?? null })),
  };
}

/**
 * When a request must be answered: 24 hours after it arrives, but never later than 2 hours before the start.
 * Used by the payments step when a paid booking enters 'awaiting_owner'.
 */
export function ownerRespondBy(startsAt: Date, now = new Date()): Date {
  const byWindow = now.getTime() + OWNER_RESPONSE_HOURS * 3_600_000;
  const beforeStart = startsAt.getTime() - OWNER_RESPONSE_BEFORE_START_HOURS * 3_600_000;
  return new Date(Math.max(now.getTime(), Math.min(byWindow, beforeStart)));
}

/** Locks one of my bookings that is waiting for my answer. Another owner's booking looks missing. */
async function lockRequest(conn: PoolConnection, ownerId: number, publicId: string): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT b.id, b.status, b.space_id, b.owner_respond_by FROM bookings b JOIN spaces s ON s.id = b.space_id
      WHERE b.public_id = ? AND s.owner_id = ? FOR UPDATE`,
    [publicId, ownerId],
  );
  const b = rows[0];
  if (!b) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  if (b.status !== 'awaiting_owner') throw new HttpError(409, 'This booking is not waiting for your answer any more.', 'not_awaiting_owner');
  if (b.owner_respond_by && (b.owner_respond_by as Date).getTime() <= Date.now()) {
    throw new HttpError(409, 'The time to answer this request has passed; it is being declined automatically.', 'response_deadline_passed');
  }
  return b;
}

async function getOwnerBooking(ownerId: number, publicId: string): Promise<OwnerBooking> {
  const [rows] = await pool.query<RowDataPacket[]>(`${OWNER_BOOKING_SELECT} WHERE b.public_id = ? AND s.owner_id = ?`, [publicId, ownerId]);
  if (!rows[0]) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return toOwnerBooking(rows[0]);
}

export async function approveBooking(ownerId: number, publicId: string): Promise<OwnerBooking> {
  await withTransaction(async (conn) => {
    const b = await lockRequest(conn, ownerId, publicId);
    await conn.execute("UPDATE bookings SET status = 'confirmed', owner_respond_by = NULL WHERE id = ?", [b.id]);
    await audit(conn, ownerId, 'owner_booking_approve', 'booking', Number(b.id));
    await notifyBooking(conn, Number(b.id), 'approved');
  });
  return getOwnerBooking(ownerId, publicId);
}

/** Cancels a paid request: frees its time slots and marks the payment for refund. Runs in the caller's transaction. */
async function cancelRequest(conn: PoolConnection, bookingId: number, by: 'owner' | 'system', reason: string): Promise<void> {
  await conn.execute(
    "UPDATE bookings SET status = 'cancelled', cancelled_by = ?, cancel_reason = ?, refund_due = 1, owner_respond_by = NULL WHERE id = ?",
    [by, reason.slice(0, 255), bookingId],
  );
  await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [bookingId]);
}

export async function declineBooking(ownerId: number, publicId: string, reason: string): Promise<OwnerBooking> {
  await withTransaction(async (conn) => {
    const b = await lockRequest(conn, ownerId, publicId);
    await cancelRequest(conn, Number(b.id), 'owner', `Declined by the space: ${reason}`);
    await audit(conn, ownerId, 'owner_booking_decline', 'booking', Number(b.id), { reason });
    await notifyBooking(conn, Number(b.id), 'declined');
  });
  return getOwnerBooking(ownerId, publicId);
}

/** Job (every 5 minutes): requests the owner did not answer in time are declined and marked for refund. */
export async function autoDeclineOverdue(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM bookings WHERE status = 'awaiting_owner' AND owner_respond_by IS NOT NULL AND owner_respond_by <= UTC_TIMESTAMP() LIMIT 200",
  );
  let count = 0;
  for (const row of due) {
    const done = await withTransaction(async (conn) => {
      const [[b]] = await conn.query<RowDataPacket[]>('SELECT id, status, owner_respond_by FROM bookings WHERE id = ? FOR UPDATE', [row.id]);
      if (!b || b.status !== 'awaiting_owner' || !b.owner_respond_by || (b.owner_respond_by as Date).getTime() > Date.now()) return false;
      await cancelRequest(conn, Number(b.id), 'system', 'The space did not answer in time');
      await audit(conn, null, 'booking_auto_decline', 'booking', Number(b.id));
      await notifyBooking(conn, Number(b.id), 'auto_declined');
      return true;
    });
    if (done) count += 1;
  }
  return count;
}
