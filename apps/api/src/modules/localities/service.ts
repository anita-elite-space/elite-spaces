// Areas (localities). Studios store the area name; this table is the list of allowed names.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { CITIES, type AdminLocality, type Locality } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import type { LocalityCreateBody, LocalityUpdateBody } from './schema';

export const DEFAULT_CITY = 'Pune';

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
         COALESCE(SUM(s.status = 'verified'), 0) AS live_count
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
        throw new HttpError(409, `${live.n} live studio(s) use this area. Move or suspend them first.`, 'area_in_use');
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

/** Throws 400 unless `name` is an active area. Used when studios are created or moved. */
export async function assertActiveLocality(conn: PoolConnection, name: string, city = DEFAULT_CITY): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT 1 FROM localities WHERE name = ? AND city = ? AND is_active = 1', [
    name,
    city,
  ]);
  if (!rows[0]) throw new HttpError(400, `"${name}" is not one of our areas in ${city}. Choose an area from the list.`, 'unknown_area');
}
