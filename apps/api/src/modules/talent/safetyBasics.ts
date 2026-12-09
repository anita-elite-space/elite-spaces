// Talent safety basics (docs/product/elite-talent-business-rules.md section 21):
// - emergency contacts (1-3, private: the talent and safety/verification admins only), required before getting work;
// - police verification (marked by an admin after an offline check, with an expiry date), required for events with children.
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { MAX_EMERGENCY_CONTACTS, type EmergencyContact } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { POLICE_OK_SQL } from './service';

type Db = PoolConnection | typeof pool;

export async function contactsOf(talentId: number): Promise<EmergencyContact[]> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT name, relation, phone FROM talent_emergency_contacts WHERE talent_id = ? ORDER BY id', [talentId]);
  return rows.map((r) => ({ name: r.name, relation: r.relation, phone: r.phone }));
}

/** Replaces the contacts (1 to 3). A contact cannot be the talent's own number. */
export async function replaceContacts(actorId: number, talentId: number, contacts: EmergencyContact[]): Promise<EmergencyContact[]> {
  if (contacts.length < 1 || contacts.length > MAX_EMERGENCY_CONTACTS) {
    throw new HttpError(400, `Add 1 to ${MAX_EMERGENCY_CONTACTS} emergency contacts.`, 'bad_contacts');
  }
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT t.id, t.contact_phone, u.phone AS account_phone FROM talent_profiles t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ? FOR UPDATE',
      [talentId],
    );
    if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    const own = new Set([rows[0].contact_phone, rows[0].account_phone].filter(Boolean));
    if (contacts.some((c) => own.has(c.phone))) throw new HttpError(400, 'An emergency contact must be someone else, not your own number.', 'own_number');
    if (new Set(contacts.map((c) => c.phone)).size !== contacts.length) throw new HttpError(400, 'Each contact needs a different number.', 'duplicate_contact');
    await conn.execute('DELETE FROM talent_emergency_contacts WHERE talent_id = ?', [talentId]);
    await conn.query('INSERT INTO talent_emergency_contacts (talent_id, name, relation, phone) VALUES ?', [
      contacts.map((c) => [talentId, c.name, c.relation, c.phone]),
    ]);
    // The audit log records that contacts changed, never the numbers themselves.
    await audit(conn, actorId, 'emergency_contacts_update', 'talent', talentId, { count: contacts.length });
  });
  return contactsOf(talentId);
}

/** Throws unless every talent has at least one emergency contact ("before getting bookings"). */
export async function assertHaveEmergencyContacts(db: Db, talentIds: number[]): Promise<void> {
  if (!talentIds.length) return;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT COALESCE(t.stage_name, t.first_name) AS name FROM talent_profiles t
      WHERE t.id IN (?) AND NOT EXISTS (SELECT 1 FROM talent_emergency_contacts c WHERE c.talent_id = t.id)`,
    [talentIds],
  );
  if (rows.length) {
    throw new HttpError(409, `Add an emergency contact for ${rows.map((r) => r.name).join(', ')} first (safety rule).`, 'emergency_contact_required');
  }
}

/** Throws unless every talent is police verified today (events with children). */
export async function assertPoliceVerified(db: Db, talentIds: number[]): Promise<void> {
  if (!talentIds.length) return;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT COALESCE(t.stage_name, t.first_name) AS name FROM talent_profiles t WHERE t.id IN (?) AND NOT ${POLICE_OK_SQL}`,
    [talentIds],
  );
  if (rows.length) {
    throw new HttpError(409, `Events with children need 🛡️ police-verified talent (${rows.map((r) => r.name).join(', ')} is not).`, 'police_verification_required');
  }
}

/** Admin marks police verification after checking the certificate offline. */
export async function setPolice(adminId: number, talentId: number, verifiedUntil: string, note: string): Promise<void> {
  await withTransaction(async (conn) => {
    const [res] = await conn.query<RowDataPacket[]>('SELECT id FROM talent_profiles WHERE id = ? FOR UPDATE', [talentId]);
    if (!res[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    await conn.execute('UPDATE talent_profiles SET police_verified_until = ?, police_note = ? WHERE id = ?', [verifiedUntil, note, talentId]);
    await audit(conn, adminId, 'police_verified', 'talent', talentId, { until: verifiedUntil, note });
  });
}

export async function clearPolice(adminId: number, talentId: number, note: string): Promise<void> {
  await withTransaction(async (conn) => {
    const [res] = await conn.query<RowDataPacket[]>('SELECT id FROM talent_profiles WHERE id = ? FOR UPDATE', [talentId]);
    if (!res[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    await conn.execute('UPDATE talent_profiles SET police_verified_until = NULL, police_note = ? WHERE id = ?', [note, talentId]);
    await audit(conn, adminId, 'police_removed', 'talent', talentId, { note });
  });
}
