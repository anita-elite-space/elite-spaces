// Areas (localities). Spaces store the area name as typed (any city); this table is the list customers pick from
// in search. New areas join it when a space in them is published (ensureAreaForSpace) or when an admin adds them.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { CITIES, type AdminLocality, type Locality, type PincodeLookup } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import type { LocalityCreateBody, LocalityUpdateBody } from './schema';

/** Constant list (not user input), used to sort areas by city in the order of CITIES. */
const CITY_ORDER = CITIES.map((c) => `'${c}'`).join(', ');

/** Public list for search and forms: active areas only. */
export async function listActive(city?: string): Promise<Locality[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, name, city FROM localities WHERE is_active = 1 ${city ? 'AND city = ?' : ''}
      ORDER BY FIELD(city, ${CITY_ORDER}), sort_order, name`,
    city ? [city] : [],
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.name, city: r.city }));
}

const ADMIN_SELECT = `
  SELECT l.id, l.name, l.city, l.is_active, l.sort_order,
         COUNT(s.id) AS studio_count,
         COALESCE(SUM(s.status = 'verified'), 0) AS live_count,
         (SELECT GROUP_CONCAT(CONCAT(lp.pincode, ':', p.post_offices) ORDER BY lp.pincode SEPARATOR '|')
            FROM locality_pincodes lp JOIN pincodes p ON p.pincode = lp.pincode WHERE lp.locality_id = l.id) AS pins
    FROM localities l
    LEFT JOIN spaces s ON s.locality = l.name AND s.city = l.city`;

function toAdmin(r: RowDataPacket): AdminLocality {
  return {
    id: Number(r.id),
    name: r.name,
    city: r.city,
    isActive: Boolean(r.is_active),
    sortOrder: Number(r.sort_order),
    studioCount: Number(r.studio_count),
    liveStudioCount: Number(r.live_count),
    pincodes: (r.pins ? String(r.pins).split('|') : []).map((x) => ({ pincode: x.slice(0, 6), postOffices: x.slice(7) })),
  };
}

export async function listAll(): Promise<AdminLocality[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} GROUP BY l.id ORDER BY FIELD(l.city, ${CITY_ORDER}), l.sort_order, l.name`);
  return rows.map(toAdmin);
}

async function getOne(id: number): Promise<AdminLocality> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE l.id = ? GROUP BY l.id`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Area not found', 'area_not_found');
  return toAdmin(rows[0]);
}

const duplicate = (err: unknown) => (err as { code?: string }).code === 'ER_DUP_ENTRY';

export async function create(actorId: number, body: LocalityCreateBody): Promise<AdminLocality> {
  const id = await withTransaction(async (conn) => {
    try {
      const [res] = await conn.execute<ResultSetHeader>('INSERT INTO localities (name, city, sort_order) VALUES (?, ?, ?)', [
        body.name,
        body.city,
        body.sortOrder ?? 0,
      ]);
      await audit(conn, actorId, 'area_create', 'locality', res.insertId, { name: body.name, city: body.city });
      return res.insertId;
    } catch (err) {
      if (duplicate(err)) throw new HttpError(409, `${body.name} already exists in ${body.city}`, 'area_exists');
      throw err;
    }
  });
  return getOne(id);
}

/**
 * Rename (studios in the area are renamed in the same transaction), reorder, or switch on/off.
 * An area can only be switched off when no live studio uses it.
 */
export async function update(actorId: number, id: number, body: LocalityUpdateBody): Promise<AdminLocality> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, name, city FROM localities WHERE id = ? FOR UPDATE', [id]);
    const area = rows[0];
    if (!area) throw new HttpError(404, 'Area not found', 'area_not_found');

    if (body.isActive === false) {
      const [[live]] = await conn.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS n FROM spaces WHERE locality = ? AND city = ? AND status = 'verified'",
        [area.name, area.city],
      );
      if (Number(live.n) > 0) {
        throw new HttpError(409, `${live.n} live space(s) use this area. Move or suspend them first.`, 'area_in_use');
      }
    }
    try {
      await conn.execute(
        `UPDATE localities SET name = COALESCE(?, name), is_active = COALESCE(?, is_active), sort_order = COALESCE(?, sort_order) WHERE id = ?`,
        [body.name ?? null, body.isActive === undefined ? null : body.isActive, body.sortOrder ?? null, id],
      );
    } catch (err) {
      if (duplicate(err)) throw new HttpError(409, 'That area already exists', 'area_exists');
      throw err;
    }
    if (body.name && body.name !== area.name) {
      await conn.execute('UPDATE spaces SET locality = ? WHERE locality = ? AND city = ?', [body.name, area.name, area.city]);
    }
    await audit(conn, actorId, 'area_update', 'locality', id, { ...body, previous_name: area.name });
  });
  return getOne(id);
}

// ---------------------------------------------------------------- pincodes

/** "Shukrawar Peth S.O (Pune)" -> "Shukrawar Peth": a post office name as an area suggestion. */
function officeAsArea(office: string): string {
  return office.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+(S\.?O|B\.?O|H\.?O|G\.?P\.?O)\.?$/i, '').trim();
}

/**
 * A pincode's city and area for the space form: our areas linked to it, otherwise its main post office as a
 * suggestion. Owners can change both, and can list a space in any city.
 */
export async function lookupPincode(pincode: string): Promise<PincodeLookup> {
  const [[p]] = await pool.query<RowDataPacket[]>('SELECT pincode, city, post_offices FROM pincodes WHERE pincode = ?', [pincode]);
  if (!p) throw new HttpError(404, 'We don’t have this pincode in our list. Type the city and area yourself.', 'unknown_pincode');
  const [areas] = await pool.query<RowDataPacket[]>(
    `SELECT l.id, l.name, l.city FROM locality_pincodes lp JOIN localities l ON l.id = lp.locality_id
      WHERE lp.pincode = ? AND l.is_active = 1 ORDER BY l.sort_order, l.name`,
    [pincode],
  );
  const firstOffice = officeAsArea(String(p.post_offices ?? '').split(', ')[0] ?? '');
  return {
    pincode: p.pincode,
    city: p.city,
    postOffices: p.post_offices,
    areas: areas.map((a) => ({ id: Number(a.id), name: a.name, city: a.city })),
    suggestedArea: areas[0]?.name ?? (firstOffice.length >= 2 ? firstOffice : null),
  };
}

/**
 * When a space is published: its area joins Admin → Areas if it is new (so customers can pick it in search), and
 * its pincode is linked to that area when the pincode is in our list for the same city. Audited.
 */
export async function ensureAreaForSpace(conn: PoolConnection, actorId: number, space: { city: string; locality: string; pincode: string | null }): Promise<void> {
  const [[existing]] = await conn.query<RowDataPacket[]>('SELECT id FROM localities WHERE city = ? AND name = ?', [space.city, space.locality]);
  let localityId = existing ? Number(existing.id) : 0;
  if (!existing) {
    const [res] = await conn.execute<ResultSetHeader>('INSERT INTO localities (name, city, sort_order) VALUES (?, ?, 0)', [space.locality, space.city]);
    localityId = res.insertId;
    await audit(conn, actorId, 'area_create', 'locality', localityId, { name: space.locality, city: space.city, from_space: true });
  }
  if (!space.pincode) return;
  const [[p]] = await conn.query<RowDataPacket[]>('SELECT city FROM pincodes WHERE pincode = ?', [space.pincode]);
  if (!p || p.city !== space.city) return;
  const [res] = await conn.execute<ResultSetHeader>('INSERT IGNORE INTO locality_pincodes (locality_id, pincode) VALUES (?, ?)', [localityId, space.pincode]);
  if (res.affectedRows) await audit(conn, actorId, 'area_pincode_add', 'locality', localityId, { pincode: space.pincode, from_space: true });
}

/** Admin: add a pincode to an area (only pincodes from the official list). */
export async function addPincode(actorId: number, localityId: number, pincode: string): Promise<AdminLocality> {
  await withTransaction(async (conn) => {
    const [[l]] = await conn.query<RowDataPacket[]>('SELECT id, city FROM localities WHERE id = ? FOR UPDATE', [localityId]);
    if (!l) throw new HttpError(404, 'Area not found', 'area_not_found');
    const [[p]] = await conn.query<RowDataPacket[]>('SELECT city FROM pincodes WHERE pincode = ?', [pincode]);
    if (!p) throw new HttpError(400, 'This pincode is not in our pincode list.', 'unknown_pincode');
    if (p.city !== l.city) throw new HttpError(400, `Pincode ${pincode} is in ${p.city}, not ${l.city}.`, 'pincode_other_city');
    await conn.execute('INSERT IGNORE INTO locality_pincodes (locality_id, pincode) VALUES (?, ?)', [localityId, pincode]);
    await audit(conn, actorId, 'area_pincode_add', 'locality', localityId, { pincode });
  });
  return getOne(localityId);
}

export async function removePincode(actorId: number, localityId: number, pincode: string): Promise<AdminLocality> {
  await withTransaction(async (conn) => {
    await conn.execute('DELETE FROM locality_pincodes WHERE locality_id = ? AND pincode = ?', [localityId, pincode]);
    await audit(conn, actorId, 'area_pincode_remove', 'locality', localityId, { pincode });
  });
  return getOne(localityId);
}
