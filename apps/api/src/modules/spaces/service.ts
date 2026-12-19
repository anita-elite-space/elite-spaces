// Business logic for spaces. Keep SQL here, not in routes.
import type { RowDataPacket } from 'mysql2/promise';
import { SLOT_MINUTES, SPACE_TYPES, type SpaceType, type CustomerPrices, type Paginated, type SpaceAvailability, type SpaceDetail, type SpaceSummary } from '@elite/shared';
import { pool } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { addMinutes, hhmmToMinutes, istToUtc, weekdayOf } from '../../utils/time';
import type { SearchQuery, SpaceRef } from './schema';

/**
 * SQL condition: booking b still occupies its slots.
 * Cancelled/refunded bookings have their slots deleted; a hold past its expiry no longer counts
 * even before the expireHolds job has cleaned it up.
 */
export const ACTIVE_BOOKING_SQL = "NOT (b.status = 'held' AND b.hold_expires_at <= UTC_TIMESTAMP())";

/** Lowest hourly customer price of a studio (base price or a cheaper slot price). */
const FROM_PRICE_SQL = `LEAST(s.price_per_hour_paise, COALESCE((SELECT MIN(sp.price_paise) FROM space_prices sp
     WHERE sp.space_id = s.id AND sp.slot IN ('morning', 'afternoon', 'evening', 'weekend')), s.price_per_hour_paise))`;

export const SUMMARY_COLUMNS = `
  s.id, s.slug, s.name, s.locality, s.city, s.space_type, s.activities, s.area_sqft, s.capacity, s.price_per_hour_paise, ${FROM_PRICE_SQL} AS from_price_paise,
  s.rating_avg, s.rating_count,
  (SELECT v.status = 'verified' FROM space_verifications v WHERE v.space_id = s.id) AS property_verified,
  s.instant_book, s.lat, s.lng,
  (SELECT p.url FROM space_photos p WHERE p.space_id = s.id ORDER BY p.sort_order, p.id LIMIT 1) AS photo_url`;

/** Columns needed by buildSpaceDetail plus owner/admin fields. Use with `FROM spaces s`. */
export const DETAIL_COLUMNS = `${SUMMARY_COLUMNS},
  s.description, s.access_note, s.address, s.pincode, s.min_booking_minutes, s.buffer_minutes, s.cancellation_policy,
  s.status, s.review_note, s.owner_id, s.created_at, s.updated_at, s.deposit_paise,
  s.close_reason, s.close_note, s.close_requested_at, s.close_approved_at, s.status_before_close, s.owner_terms_version, s.pricing_terms_version`;

/** The activities SET column ("dance,events") as a list, main activity first. */
export function parseActivities(value: unknown, main: string): SpaceType[] {
  const list = String(value ?? '').split(',').filter((a): a is SpaceType => (SPACE_TYPES as readonly string[]).includes(a));
  return [main as SpaceType, ...list.filter((a) => a !== main)];
}

export function toSummary(r: RowDataPacket): SpaceSummary {
  return {
    id: Number(r.id),
    slug: r.slug,
    name: r.name,
    locality: r.locality,
    city: r.city,
    spaceType: r.space_type,
    activities: parseActivities(r.activities, r.space_type),
    areaSqft: r.area_sqft === null || r.area_sqft === undefined ? null : Number(r.area_sqft),
    capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity),
    pricePerHourPaise: Number(r.price_per_hour_paise),
    fromPricePerHourPaise: Number(r.from_price_paise ?? r.price_per_hour_paise),
    verifiedSpace: Boolean(Number(r.property_verified ?? 0)),
    ratingAvg: r.rating_avg === null ? null : Number(r.rating_avg),
    ratingCount: Number(r.rating_count),
    instantBook: Boolean(r.instant_book),
    lat: r.lat === null ? null : Number(r.lat),
    lng: r.lng === null ? null : Number(r.lng),
    // Cards and lists use the small copy of our uploaded photos (older pasted links stay as they are).
    photoUrl: r.photo_url ? (String(r.photo_url).startsWith('/spaces/photos/') ? `${r.photo_url}?size=thumb` : r.photo_url) : null,
  };
}

/** Public search over verified spaces. Every filter value goes in as a bound parameter. */
export async function searchSpaces(q: SearchQuery): Promise<Paginated<SpaceSummary>> {
  const where: string[] = ["s.status = 'verified'"];
  const params: unknown[] = [];

  if (q.city) {
    where.push('s.city = ?');
    params.push(q.city);
  }
  if (q.pincode) {
    // Spaces with that pincode, and spaces in any of our areas that cover it.
    where.push(`(s.pincode = ? OR EXISTS (SELECT 1 FROM locality_pincodes lp JOIN localities l ON l.id = lp.locality_id
                                           WHERE lp.pincode = ? AND l.name = s.locality AND l.city = s.city))`);
    params.push(q.pincode, q.pincode);
  }
  if (q.locality) {
    where.push('s.locality = ?');
    params.push(q.locality);
  }
  if (q.type) {
    where.push('FIND_IN_SET(?, s.activities) > 0');
    params.push(q.type);
  }
  if (q.guests !== undefined) {
    // Spaces without a seating number are left out when a guest number is asked for.
    where.push('s.capacity >= ?');
    params.push(q.guests);
  }
  if (q.minPricePaise !== undefined) {
    where.push(`${FROM_PRICE_SQL} >= ?`);
    params.push(q.minPricePaise);
  }
  if (q.maxPricePaise !== undefined) {
    where.push(`${FROM_PRICE_SQL} <= ?`);
    params.push(q.maxPricePaise);
  }
  if (q.date && q.startTime && q.endTime) {
    const startMin = hhmmToMinutes(q.startTime);
    const endMin = hhmmToMinutes(q.endTime);
    const from = istToUtc(q.date, startMin);
    const to = istToUtc(q.date, endMin);
    // Open for the whole requested window...
    where.push(`EXISTS (SELECT 1 FROM availability_rules r
                         WHERE r.space_id = s.id AND r.weekday = ?
                           AND TIME_TO_SEC(r.open_time) <= ? AND TIME_TO_SEC(r.close_time) >= ?)`);
    params.push(weekdayOf(q.date), startMin * 60, endMin * 60);
    // ...with no booked slot...
    where.push(`NOT EXISTS (SELECT 1 FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
                             WHERE bs.space_id = s.id AND bs.slot_start >= ? AND bs.slot_start < ? AND ${ACTIVE_BOOKING_SQL})`);
    params.push(from, to);
    // ...and no owner block.
    where.push(`NOT EXISTS (SELECT 1 FROM availability_blocks ab
                             WHERE ab.space_id = s.id AND ab.starts_at < ? AND ab.ends_at > ?)`);
    params.push(to, from);
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SUMMARY_COLUMNS}
       FROM spaces s
      WHERE ${where.join(' AND ')}
      ORDER BY s.rating_avg IS NULL, s.rating_avg DESC, s.id
      LIMIT ? OFFSET ?`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { items: rows.map(toSummary), page: q.page, pageSize: q.pageSize };
}

async function findVerifiedSpace(ref: SpaceRef): Promise<RowDataPacket> {
  const [key, value] = 'id' in ref ? ['s.id', ref.id] : ['s.slug', ref.slug];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE ${key} = ? AND s.status = 'verified'`,
    [value],
  );
  if (!rows[0]) throw new HttpError(404, 'Space not found', 'space_not_found');
  return rows[0];
}

export async function getSpace(ref: SpaceRef): Promise<SpaceDetail> {
  return buildSpaceDetail(await findVerifiedSpace(ref));
}

/** Full public detail for a row selected with DETAIL_COLUMNS. Only public fields are copied. */
export async function buildSpaceDetail(s: RowDataPacket): Promise<SpaceDetail> {
  const id = Number(s.id);
  const [[photos], [equipment], [rules], [hours], prices] = await Promise.all([
    pool.query<RowDataPacket[]>('SELECT id, url FROM space_photos WHERE space_id = ? ORDER BY sort_order, id', [id]),
    pool.query<RowDataPacket[]>('SELECT name, quantity FROM equipment WHERE space_id = ? ORDER BY id', [id]),
    pool.query<RowDataPacket[]>('SELECT rule_text FROM space_rules WHERE space_id = ? ORDER BY id', [id]),
    pool.query<RowDataPacket[]>(
      `SELECT weekday, TIME_FORMAT(open_time, '%H:%i') AS open, TIME_FORMAT(close_time, '%H:%i') AS close
         FROM availability_rules WHERE space_id = ? ORDER BY weekday, open_time`,
      [id],
    ),
    customerPrices(pool, id),
  ]);
  return {
    ...toSummary(s),
    description: s.description,
    address: s.address,
    pincode: s.pincode ?? null,
    city: s.city,
    minBookingMinutes: Number(s.min_booking_minutes),
    bufferMinutes: Number(s.buffer_minutes),
    cancellationPolicy: s.cancellation_policy,
    photos: photos.map((p) => ({ id: Number(p.id), url: p.url })),
    equipment: equipment.map((e) => ({ name: e.name, quantity: Number(e.quantity) })),
    rules: rules.map((r) => r.rule_text),
    openingHours: hours.map((h) => ({ weekday: Number(h.weekday), open: h.open, close: h.close })),
    prices,
    depositPaise: Number(s.deposit_paise ?? 0),
  };
}

/** Customer prices by slot (paise); slots without a row are left out and use the base price. */
export async function customerPrices(db: Pick<typeof pool, 'query'>, spaceId: number): Promise<CustomerPrices> {
  const [rows] = await db.query<RowDataPacket[]>('SELECT slot, price_paise FROM space_prices WHERE space_id = ?', [spaceId]);
  return Object.fromEntries(rows.map((r) => [r.slot, Number(r.price_paise)])) as CustomerPrices;
}

/** 30-minute slots for one local date, each marked available or not. */
export async function getAvailability(ref: SpaceRef, date: string): Promise<SpaceAvailability> {
  const s = await findVerifiedSpace(ref);
  const spaceId = Number(s.id);
  const dayStart = istToUtc(date, 0);
  const dayEnd = istToUtc(date, 24 * 60);

  const [[rules], [taken], [blocks]] = await Promise.all([
    pool.query<RowDataPacket[]>(
      'SELECT TIME_TO_SEC(open_time) DIV 60 AS open_min, TIME_TO_SEC(close_time) DIV 60 AS close_min FROM availability_rules WHERE space_id = ? AND weekday = ?',
      [spaceId, weekdayOf(date)],
    ),
    pool.query<RowDataPacket[]>(
      `SELECT bs.slot_start FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
        WHERE bs.space_id = ? AND bs.slot_start >= ? AND bs.slot_start < ? AND ${ACTIVE_BOOKING_SQL}`,
      [spaceId, dayStart, dayEnd],
    ),
    pool.query<RowDataPacket[]>(
      'SELECT starts_at, ends_at FROM availability_blocks WHERE space_id = ? AND starts_at < ? AND ends_at > ?',
      [spaceId, dayEnd, dayStart],
    ),
  ]);

  const takenSet = new Set(taken.map((t) => (t.slot_start as Date).getTime()));
  const now = Date.now();
  const slots = new Map<number, SpaceAvailability['slots'][number]>();
  for (const rule of rules) {
    for (let m = Number(rule.open_min); m + SLOT_MINUTES <= Number(rule.close_min); m += SLOT_MINUTES) {
      const start = istToUtc(date, m);
      const end = addMinutes(start, SLOT_MINUTES);
      const blocked = blocks.some((b) => (b.starts_at as Date) < end && (b.ends_at as Date) > start);
      slots.set(start.getTime(), {
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        available: start.getTime() > now && !takenSet.has(start.getTime()) && !blocked,
      });
    }
  }
  return {
    spaceId,
    date,
    slotMinutes: SLOT_MINUTES,
    minBookingMinutes: Number(s.min_booking_minutes),
    slots: [...slots.entries()].sort(([a], [b]) => a - b).map(([, v]) => v),
  };
}
