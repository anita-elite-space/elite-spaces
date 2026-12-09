// Get Matched (docs/product/elite-talent-business-rules.md section 20): a customer sends an event brief; our team
// replies with a shortlist of up to 3 suitable, available talents within 6 working hours; the customer picks one,
// which becomes a normal talent enquiry ("the normal booking flow continues"). Keep SQL here, not in routes.
// Privacy: customers only ever see public talent data (PUBLIC_COLUMNS); talents never see the customer.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MATCH_RESPONSE_HOURS,
  MAX_OPEN_MATCH_REQUESTS,
  type AdminMatchRequest,
  type MatchPick,
  type MatchRequest,
  type TalentCategory,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findContactInfo } from '../../utils/contactFilter';
import { addWorkingHours } from '../../utils/workingHours';
import { PUBLIC_COLUMNS, PUBLIC_WHERE, toSummary } from '../talent/service';
import { assertConductAccepted } from '../users/service';
import { assertHaveEmergencyContacts, assertPoliceVerified } from '../talent/safetyBasics';
import type { MatchBriefBody, ShortlistBody } from './schema';

const OPEN = "('new', 'shortlisted', 'more_requested')";
/** Waiting for our team (a shortlist is due). */
const WAITING = "('new', 'more_requested')";

const REQUEST_COLUMNS = `r.id, r.user_id, r.categories, r.event_type, r.event_date, TIME_FORMAT(r.event_time, '%H:%i') AS event_time,
  r.duration_minutes, r.city, r.venue, r.guests, r.involves_minors, r.budget_min_paise, r.budget_max_paise, r.style, r.mood, r.notes,
  r.status, r.customer_comment, r.admin_note, r.due_at, r.picked_talent_id, r.created_at`;

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toRequest(r: RowDataPacket, shortlist: MatchPick[]): MatchRequest {
  return {
    id: Number(r.id),
    categories: r.categories ? (String(r.categories).split(',') as TalentCategory[]) : [],
    eventType: r.event_type,
    eventDate: (r.event_date as Date).toISOString().slice(0, 10),
    eventTime: r.event_time ?? null,
    durationMinutes: num(r.duration_minutes),
    city: r.city,
    venue: r.venue ?? null,
    guests: num(r.guests),
    involvesMinors: Boolean(r.involves_minors),
    budgetMinPaise: num(r.budget_min_paise),
    budgetMaxPaise: num(r.budget_max_paise),
    style: r.style ?? null,
    mood: r.mood ?? null,
    notes: r.notes ?? null,
    status: r.status,
    dueAt: (r.due_at as Date).toISOString(),
    customerComment: r.customer_comment ?? null,
    adminNote: r.admin_note ?? null,
    shortlist,
    pickedTalentId: num(r.picked_talent_id),
    createdAt: (r.created_at as Date).toISOString(),
  };
}

/** The customer's view of a shortlist: only public talent data; talents no longer public are shown as unavailable. */
async function customerShortlist(requestId: number): Promise<MatchPick[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT talent_id, note, availability_confirmed FROM match_shortlist WHERE request_id = ? ORDER BY position, id',
    [requestId],
  );
  if (!rows.length) return [];
  const [pub] = await pool.query<RowDataPacket[]>(`SELECT ${PUBLIC_COLUMNS} FROM talent_profiles t WHERE t.id IN (?) AND ${PUBLIC_WHERE}`, [
    rows.map((r) => r.talent_id),
  ]);
  const byId = new Map(pub.map((p) => [Number(p.id), toSummary(p)]));
  return rows.map((r) => {
    const talent = byId.get(Number(r.talent_id)) ?? null;
    return { talent, available: talent !== null, note: r.note ?? null, availabilityConfirmed: Boolean(r.availability_confirmed) };
  });
}

/** Free text must not carry contact details (golden rule: all contact goes through us). */
function assertNoContact(body: Partial<MatchBriefBody>) {
  for (const [field, label] of [['venue', 'the venue'], ['style', 'style'], ['mood', 'mood'], ['notes', 'your notes']] as const) {
    const found = findContactInfo(body[field] as string | null | undefined);
    if (found) throw new HttpError(400, `Please remove ${found} from ${label}. Our team will call you on your registered number.`, 'contact_details');
  }
}

// ---------------------------------------------------------------- customer

export async function createRequest(userId: number, body: MatchBriefBody): Promise<MatchRequest> {
  assertNoContact(body);
  const id = await withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]); // one request at a time per user
    await assertConductAccepted(conn, userId);
    const [[open]] = await conn.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM match_requests WHERE user_id = ? AND status IN ${OPEN}`, [userId]);
    if (Number(open.n) >= MAX_OPEN_MATCH_REQUESTS) {
      throw new HttpError(409, `You already have ${open.n} open requests. Pick from a shortlist or cancel one first.`, 'too_many_requests');
    }
    const dueAt = addWorkingHours(new Date(), MATCH_RESPONSE_HOURS);
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO match_requests (user_id, categories, event_type, event_date, event_time, duration_minutes, city, venue, guests,
                                   involves_minors, budget_min_paise, budget_max_paise, style, mood, notes, due_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId, body.categories.join(','), body.eventType, body.eventDate, body.eventTime ?? null, body.durationMinutes ?? null, body.city,
        body.venue ?? null, body.guests ?? null, body.involvesMinors ? 1 : 0, body.budgetMinPaise ?? null, body.budgetMaxPaise ?? null, body.style ?? null,
        body.mood ?? null, body.notes ?? null, dueAt,
      ],
    );
    await audit(conn, userId, 'match_request_create', 'match_request', res.insertId, { categories: body.categories });
    return res.insertId;
  });
  return getOwn(userId, id);
}

export async function getOwn(userId: number, id: number): Promise<MatchRequest> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${REQUEST_COLUMNS} FROM match_requests r WHERE r.id = ? AND r.user_id = ?`, [id, userId]);
  if (!rows[0]) throw new HttpError(404, 'Request not found', 'match_not_found');
  return toRequest(rows[0], await customerShortlist(id));
}

export async function listOwn(userId: number): Promise<MatchRequest[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${REQUEST_COLUMNS} FROM match_requests r WHERE r.user_id = ? ORDER BY r.status IN ${OPEN} DESC, r.created_at DESC LIMIT 50`,
    [userId],
  );
  return Promise.all(rows.map(async (r) => toRequest(r, await customerShortlist(Number(r.id)))));
}

async function lockOwn(conn: PoolConnection, userId: number, id: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${REQUEST_COLUMNS} FROM match_requests r WHERE r.id = ? AND r.user_id = ? FOR UPDATE`, [id, userId]);
  if (!rows[0]) throw new HttpError(404, 'Request not found', 'match_not_found');
  return rows[0];
}

/** The customer picks a shortlisted talent: a normal enquiry is created from the brief for our team to follow up. */
export async function pick(userId: number, id: number, talentId: number): Promise<MatchRequest> {
  await withTransaction(async (conn) => {
    const r = await lockOwn(conn, userId, id);
    if (r.status !== 'shortlisted') throw new HttpError(409, 'There is no shortlist to pick from right now.', 'not_shortlisted');
    const [inList] = await conn.query<RowDataPacket[]>(
      `SELECT s.talent_id FROM match_shortlist s JOIN talent_profiles t ON t.id = s.talent_id
        WHERE s.request_id = ? AND s.talent_id = ? AND ${PUBLIC_WHERE}`,
      [id, talentId],
    );
    if (!inList[0]) throw new HttpError(400, 'Choose one of the talents on your shortlist.', 'not_in_shortlist');
    if (r.involves_minors) await assertPoliceVerified(conn, [talentId]);

    const brief = toRequest(r, []);
    const details = [
      `Get Matched request #${id}`,
      brief.style && `Style: ${brief.style}`,
      brief.mood && `Mood: ${brief.mood}`,
      brief.budgetMinPaise != null && `Budget from ₹${(brief.budgetMinPaise / 100).toLocaleString('en-IN')}`,
      brief.notes,
    ].filter(Boolean).join(' · ').slice(0, 1000);
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO talent_enquiries (talent_id, user_id, event_type, event_date, event_time, duration_minutes, city, venue, guests, budget_paise, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        talentId, userId, brief.eventType, brief.eventDate, brief.eventTime, brief.durationMinutes, brief.city, brief.venue, brief.guests,
        brief.budgetMaxPaise ?? brief.budgetMinPaise, details,
      ],
    );
    await conn.execute("UPDATE match_requests SET status = 'picked', picked_talent_id = ?, picked_enquiry_id = ? WHERE id = ?", [talentId, res.insertId, id]);
    await audit(conn, userId, 'match_pick', 'match_request', id, { talentId, enquiryId: res.insertId });
  });
  return getOwn(userId, id);
}

/** None of these fit: back to our team with a comment and a new 6-working-hour promise. */
export async function askForMore(userId: number, id: number, comment: string): Promise<MatchRequest> {
  const found = findContactInfo(comment);
  if (found) throw new HttpError(400, `Please remove ${found} from your comment.`, 'contact_details');
  await withTransaction(async (conn) => {
    const r = await lockOwn(conn, userId, id);
    if (r.status !== 'shortlisted') throw new HttpError(409, 'You can ask for other options once you have a shortlist.', 'not_shortlisted');
    await conn.execute("UPDATE match_requests SET status = 'more_requested', customer_comment = ?, due_at = ? WHERE id = ?", [
      comment,
      addWorkingHours(new Date(), MATCH_RESPONSE_HOURS),
      id,
    ]);
    await audit(conn, userId, 'match_more_options', 'match_request', id);
  });
  return getOwn(userId, id);
}

export async function cancel(userId: number, id: number): Promise<MatchRequest> {
  await withTransaction(async (conn) => {
    const r = await lockOwn(conn, userId, id);
    if (!['new', 'shortlisted', 'more_requested'].includes(r.status)) throw new HttpError(409, 'This request is already finished.', 'match_finished');
    await conn.execute("UPDATE match_requests SET status = 'cancelled' WHERE id = ?", [id]);
    await audit(conn, userId, 'match_cancel', 'match_request', id);
  });
  return getOwn(userId, id);
}

// ---------------------------------------------------------------- admin

const ADMIN_SELECT = `SELECT ${REQUEST_COLUMNS}, u.name AS customer_name, u.phone AS customer_phone,
  (r.status IN ${WAITING} AND r.due_at < UTC_TIMESTAMP()) AS overdue
  FROM match_requests r JOIN users u ON u.id = r.user_id`;

async function toAdmin(r: RowDataPacket): Promise<AdminMatchRequest> {
  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT s.talent_id, s.note, s.availability_confirmed, COALESCE(t.stage_name, t.first_name) AS display_name, t.slug
       FROM match_shortlist s JOIN talent_profiles t ON t.id = s.talent_id WHERE s.request_id = ? ORDER BY s.position, s.id`,
    [r.id],
  );
  return {
    ...toRequest(r, await customerShortlist(Number(r.id))),
    customer: { id: Number(r.user_id), name: r.customer_name ?? null, phone: r.customer_phone },
    overdue: Boolean(Number(r.overdue)),
    shortlistAdmin: items.map((i) => ({
      talentId: Number(i.talent_id),
      displayName: i.display_name,
      slug: i.slug,
      note: i.note ?? null,
      availabilityConfirmed: Boolean(i.availability_confirmed),
    })),
  };
}

export async function adminList(status?: string): Promise<AdminMatchRequest[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ADMIN_SELECT} ${status ? 'WHERE r.status = ?' : ''}
      ORDER BY r.status IN ${WAITING} DESC, r.due_at ASC, r.id DESC LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map(toAdmin));
}

export async function adminGet(id: number): Promise<AdminMatchRequest> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE r.id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Request not found', 'match_not_found');
  return toAdmin(rows[0]);
}

/** Our team sends (or replaces) the shortlist of up to 3 public talents. */
export async function sendShortlist(adminId: number, id: number, body: ShortlistBody): Promise<AdminMatchRequest> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, involves_minors FROM match_requests WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Request not found', 'match_not_found');
    if (!['new', 'more_requested', 'shortlisted'].includes(rows[0].status)) throw new HttpError(409, 'This request is already finished.', 'match_finished');
    const ids = body.items.map((i) => i.talentId);
    // Safety rules (section 21): emergency contact for everyone; police verification for events with children.
    await assertHaveEmergencyContacts(conn, ids);
    if (rows[0].involves_minors) await assertPoliceVerified(conn, ids);
    const [ok] = await conn.query<RowDataPacket[]>(`SELECT t.id FROM talent_profiles t WHERE t.id IN (?) AND ${PUBLIC_WHERE}`, [ids]);
    if (ok.length !== ids.length) throw new HttpError(400, 'Only verified talents who are visible to customers can be shortlisted.', 'talent_not_public');

    await conn.execute('DELETE FROM match_shortlist WHERE request_id = ?', [id]);
    await conn.query('INSERT INTO match_shortlist (request_id, talent_id, note, availability_confirmed, position) VALUES ?', [
      body.items.map((i, pos) => [id, i.talentId, i.note ?? null, i.availabilityConfirmed ? 1 : 0, pos]),
    ]);
    await conn.execute("UPDATE match_requests SET status = 'shortlisted', shortlisted_at = UTC_TIMESTAMP(), handled_by = ? WHERE id = ?", [adminId, id]);
    await audit(conn, adminId, 'match_shortlist', 'match_request', id, { talents: ids });
  });
  return adminGet(id);
}

export async function close(adminId: number, id: number, reason: string): Promise<AdminMatchRequest> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status FROM match_requests WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Request not found', 'match_not_found');
    if (!['new', 'more_requested', 'shortlisted'].includes(rows[0].status)) throw new HttpError(409, 'This request is already finished.', 'match_finished');
    await conn.execute("UPDATE match_requests SET status = 'closed', admin_note = ?, handled_by = ? WHERE id = ?", [reason, adminId, id]);
    await audit(conn, adminId, 'match_close', 'match_request', id, { reason });
  });
  return adminGet(id);
}

export async function counts(): Promise<{ openMatches: number; overdueMatches: number }> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS open_n, COALESCE(SUM(due_at < UTC_TIMESTAMP()), 0) AS overdue_n FROM match_requests WHERE status IN ${WAITING}`,
  );
  return { openMatches: Number(row.open_n), overdueMatches: Number(row.overdue_n) };
}
