// Open gigs board (docs/product/elite-talent-business-rules.md section 20): admin posts an event requirement to
// matching verified talent; talent apply with their price; admin selects up to 3 and sends them to the customer
// (straight into the Get Matched shortlist when the gig came from a match request). Keep SQL here, not in routes.
// Golden rule: talent never see the customer; by decision of 2026-12-09 they never see the budget either.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { type AdminGig, type GigApplication, type TalentCategory, type TalentGig } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findContactInfo } from '../../utils/contactFilter';
import { POLICE_OK_SQL, PUBLIC_WHERE } from '../talent/service';
import { assertHaveEmergencyContacts, assertPoliceVerified } from '../talent/safetyBasics';
import { openSafetyIncident } from '../safety/service';
import { assertConductAccepted } from '../users/service';
import type { ApplyBody, GigCreateBody, GigUpdateBody, SelectBody } from './schema';

type SqlValue = string | number | boolean | Date | null;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Columns talent may see (no budget, no customer, no match link). */
const TALENT_COLUMNS = `g.id, g.title, g.categories, g.event_type, g.event_date, TIME_FORMAT(g.event_time, '%H:%i') AS event_time,
  g.duration_minutes, g.city, g.area, g.guests, g.involves_minors, g.requirements, g.apply_by, g.status`;

function toTalentGig(r: RowDataPacket): TalentGig {
  return {
    id: Number(r.id),
    title: r.title,
    categories: r.categories ? (String(r.categories).split(',') as TalentCategory[]) : [],
    eventType: r.event_type,
    eventDate: (r.event_date as Date).toISOString().slice(0, 10),
    eventTime: r.event_time ?? null,
    durationMinutes: num(r.duration_minutes),
    city: r.city,
    area: r.area ?? null,
    guests: num(r.guests),
    involvesMinors: Boolean(r.involves_minors),
    requirements: r.requirements ?? null,
    applyBy: (r.apply_by as Date).toISOString(),
    status: r.status,
    myApplication:
      r.app_status === undefined || r.app_status === null
        ? null
        : { pricePaise: Number(r.app_price), message: r.app_message ?? null, available: Boolean(r.app_available), status: r.app_status },
  };
}

function assertNoContact(text: string | null | undefined, label: string) {
  const found = findContactInfo(text);
  if (found) throw new HttpError(400, `Please remove ${found} from ${label}. All contact goes through Elite Spaces.`, 'contact_details');
}

// ---------------------------------------------------------------- talent side

/** The signed-in user's talent profile, and whether they can see gigs (verified + at least ID Verified, visible). */
type EligibleTalent = { id: number; category: string; city: string; travel: string; police: 0 | 1; contacts: number };

async function eligibleTalent(userId: number): Promise<EligibleTalent | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.id, t.category, t.city, COALESCE(t.travel_cities, '') AS travel, ${POLICE_OK_SQL} AS police,
            (SELECT COUNT(*) FROM talent_emergency_contacts c WHERE c.talent_id = t.id) AS contacts
       FROM talent_profiles t WHERE t.user_id = ? AND ${PUBLIC_WHERE}`,
    [userId],
  );
  const r = rows[0];
  return r ? { id: Number(r.id), category: r.category, city: r.city, travel: r.travel, police: Number(r.police) ? 1 : 0, contacts: Number(r.contacts) } : null;
}

/** A gig matches a talent when it wants their category and is in their city or a city they travel to. */
/** ...and, for events with children, only when the talent is police verified (rules section 21). */
const MATCHES_TALENT = `FIND_IN_SET(?, g.categories) > 0 AND (g.city = ? OR FIND_IN_SET(g.city, ?) > 0) AND (g.involves_minors = 0 OR ? = 1)`;

export async function gigsForTalent(userId: number): Promise<{ eligible: boolean; items: TalentGig[] }> {
  const t = await eligibleTalent(userId);
  if (!t) return { eligible: false, items: [] };
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${TALENT_COLUMNS}, a.price_paise AS app_price, a.message AS app_message, a.available AS app_available, a.status AS app_status
       FROM gigs g LEFT JOIN gig_applications a ON a.gig_id = g.id AND a.talent_id = ?
      WHERE (g.status = 'open' AND g.apply_by > UTC_TIMESTAMP() AND ${MATCHES_TALENT})
         OR a.id IS NOT NULL
      ORDER BY a.id IS NOT NULL, g.apply_by ASC LIMIT 100`,
    [t.id, t.category, t.city, t.travel, t.police],
  );
  return { eligible: true, items: rows.map(toTalentGig) };
}

/** Number of open gigs the talent can still apply to (for a badge on their page). */
export async function newGigCount(userId: number): Promise<number> {
  const t = await eligibleTalent(userId);
  if (!t) return 0;
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM gigs g
      WHERE g.status = 'open' AND g.apply_by > UTC_TIMESTAMP() AND ${MATCHES_TALENT}
        AND NOT EXISTS (SELECT 1 FROM gig_applications a WHERE a.gig_id = g.id AND a.talent_id = ? AND a.status <> 'withdrawn')`,
    [t.category, t.city, t.travel, t.police, t.id],
  );
  return Number(row.n);
}

async function lockOpenGigForTalent(conn: PoolConnection, gigId: number, t: EligibleTalent) {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT g.id FROM gigs g WHERE g.id = ? AND g.status = 'open' AND g.apply_by > UTC_TIMESTAMP() AND ${MATCHES_TALENT} FOR UPDATE`,
    [gigId, t.category, t.city, t.travel, t.police],
  );
  if (!rows[0]) throw new HttpError(404, 'This gig is not open for you.', 'gig_not_open');
}

/** Apply (or update / re-apply after withdrawing) with a price and message. */
export async function apply(userId: number, gigId: number, body: ApplyBody): Promise<TalentGig> {
  assertNoContact(body.message, 'your message');
  const t = await eligibleTalent(userId);
  if (!t) throw new HttpError(403, 'Only verified talent with the ✅ ID Verified badge can apply to gigs.', 'not_eligible');
  if (t.contacts === 0) throw new HttpError(409, 'Add at least one emergency contact on your talent profile before applying (safety rule).', 'emergency_contact_required');
  await withTransaction(async (conn) => {
    await assertConductAccepted(conn, userId);
    await lockOpenGigForTalent(conn, gigId, t);
    await conn.execute(
      `INSERT INTO gig_applications (gig_id, talent_id, price_paise, message, available, status) VALUES (?, ?, ?, ?, ?, 'applied')
       ON DUPLICATE KEY UPDATE price_paise = VALUES(price_paise), message = VALUES(message), available = VALUES(available), status = 'applied'`,
      [gigId, t.id, body.pricePaise, body.message ?? null, body.available ? 1 : 0],
    );
    await audit(conn, userId, 'gig_apply', 'gig', gigId, { talentId: t.id, pricePaise: body.pricePaise });
  });
  return (await gigsForTalent(userId)).items.find((g) => g.id === gigId)!;
}

export async function withdraw(userId: number, gigId: number): Promise<TalentGig> {
  const t = await eligibleTalent(userId);
  if (!t) throw new HttpError(403, 'Only verified talent can use gigs.', 'not_eligible');
  await withTransaction(async (conn) => {
    await lockOpenGigForTalent(conn, gigId, t);
    const [res] = await conn.execute<ResultSetHeader>(
      "UPDATE gig_applications SET status = 'withdrawn' WHERE gig_id = ? AND talent_id = ? AND status = 'applied'",
      [gigId, t.id],
    );
    if (res.affectedRows === 0) throw new HttpError(404, 'You have not applied to this gig.', 'no_application');
    await audit(conn, userId, 'gig_withdraw', 'gig', gigId, { talentId: t.id });
  });
  return (await gigsForTalent(userId)).items.find((g) => g.id === gigId)!;
}

// ---------------------------------------------------------------- admin side

const ADMIN_COLUMNS = `${TALENT_COLUMNS}, g.budget_min_paise, g.budget_max_paise, g.match_request_id, g.created_at,
  (SELECT COUNT(*) FROM gig_applications a WHERE a.gig_id = g.id AND a.status <> 'withdrawn') AS application_count`;

async function applicationsOf(gigId: number): Promise<GigApplication[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id, a.price_paise, a.message, a.available, a.status, a.created_at,
            t.id AS talent_id, COALESCE(t.stage_name, t.first_name) AS display_name, t.slug, t.badge, t.category,
            (${PUBLIC_WHERE}) AS is_public
       FROM gig_applications a JOIN talent_profiles t ON t.id = a.talent_id
      WHERE a.gig_id = ? ORDER BY a.status = 'withdrawn', a.price_paise, a.id`,
    [gigId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    talent: { id: Number(r.talent_id), displayName: r.display_name, slug: r.slug, badge: r.badge, category: r.category, isPublic: Boolean(Number(r.is_public)) },
    pricePaise: Number(r.price_paise),
    message: r.message ?? null,
    available: Boolean(r.available),
    status: r.status,
    createdAt: (r.created_at as Date).toISOString(),
  }));
}

async function toAdmin(r: RowDataPacket, withApplications: boolean): Promise<AdminGig> {
  const { myApplication: _ignored, ...base } = toTalentGig(r);
  return {
    ...base,
    budgetMinPaise: num(r.budget_min_paise),
    budgetMaxPaise: num(r.budget_max_paise),
    matchRequestId: num(r.match_request_id),
    applicationCount: Number(r.application_count),
    applications: withApplications ? await applicationsOf(Number(r.id)) : [],
    createdAt: (r.created_at as Date).toISOString(),
  };
}

export async function adminList(status?: string): Promise<AdminGig[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${ADMIN_COLUMNS} FROM gigs g ${status ? 'WHERE g.status = ?' : ''}
      ORDER BY FIELD(g.status, 'open', 'draft', 'closed', 'filled', 'cancelled'), g.apply_by ASC LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map((r) => toAdmin(r, false)));
}

export async function adminGet(id: number): Promise<AdminGig> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${ADMIN_COLUMNS} FROM gigs g WHERE g.id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Gig not found', 'gig_not_found');
  return toAdmin(rows[0], true);
}

export async function create(adminId: number, body: GigCreateBody): Promise<AdminGig> {
  assertNoContact(body.requirements, 'the requirements');
  assertNoContact(body.area, 'the area');
  const id = await withTransaction(async (conn) => {
    if (body.matchRequestId) {
      const [m] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM match_requests WHERE id = ? AND status IN ('new', 'more_requested', 'shortlisted')",
        [body.matchRequestId],
      );
      if (!m[0]) throw new HttpError(400, 'That match request is not open.', 'match_not_open');
    }
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO gigs (title, categories, event_type, event_date, event_time, duration_minutes, city, area, guests, involves_minors,
                         budget_min_paise, budget_max_paise, requirements, apply_by, status, match_request_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        body.title, body.categories.join(','), body.eventType, body.eventDate, body.eventTime, body.durationMinutes, body.city,
        body.area, body.guests, body.involvesMinors ? 1 : 0, body.budgetMinPaise, body.budgetMaxPaise, body.requirements, body.applyBy,
        body.publish ? 'open' : 'draft', body.matchRequestId, adminId,
      ] as SqlValue[],
    );
    await audit(conn, adminId, 'gig_create', 'gig', res.insertId, { status: body.publish ? 'open' : 'draft', matchRequestId: body.matchRequestId });
    return res.insertId;
  });
  return adminGet(id);
}

const COLUMNS = {
  title: 'title', categories: 'categories', eventType: 'event_type', eventDate: 'event_date', eventTime: 'event_time',
  durationMinutes: 'duration_minutes', city: 'city', area: 'area', guests: 'guests', involvesMinors: 'involves_minors', budgetMinPaise: 'budget_min_paise',
  budgetMaxPaise: 'budget_max_paise', requirements: 'requirements', applyBy: 'apply_by',
} as const;

export async function update(adminId: number, id: number, body: GigUpdateBody): Promise<AdminGig> {
  assertNoContact(body.requirements, 'the requirements');
  assertNoContact(body.area, 'the area');
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status FROM gigs WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Gig not found', 'gig_not_found');
    if (!['draft', 'open'].includes(rows[0].status)) throw new HttpError(409, 'Only draft or open gigs can be edited.', 'gig_finished');
    const keys = Object.keys(body) as (keyof typeof COLUMNS)[];
    await conn.execute(`UPDATE gigs SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => (k === 'categories' ? (body.categories ?? []).join(',') : ((body[k] ?? null) as SqlValue))),
      id,
    ]);
    await audit(conn, adminId, 'gig_update', 'gig', id, { fields: keys });
  });
  return adminGet(id);
}

const STATUS_CHANGES = {
  open: { from: ['draft', 'closed'], to: 'open' },
  close: { from: ['open'], to: 'closed' },
  cancel: { from: ['draft', 'open', 'closed'], to: 'cancelled' },
} as const;
export type GigAction = keyof typeof STATUS_CHANGES;

export async function changeStatus(adminId: number, id: number, action: GigAction): Promise<AdminGig> {
  const change = STATUS_CHANGES[action];
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, apply_by FROM gigs WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Gig not found', 'gig_not_found');
    if (!(change.from as readonly string[]).includes(rows[0].status)) throw new HttpError(409, `A ${rows[0].status} gig cannot be changed like that.`, 'invalid_status');
    if (action === 'open' && (rows[0].apply_by as Date).getTime() <= Date.now()) {
      throw new HttpError(400, 'Set a new apply-by time in the future first.', 'apply_by_passed');
    }
    await conn.execute('UPDATE gigs SET status = ? WHERE id = ?', [change.to, id]);
    if (action === 'cancel') await conn.execute("UPDATE gig_applications SET status = 'not_selected' WHERE gig_id = ? AND status = 'applied'", [id]);
    await audit(conn, adminId, `gig_${action}`, 'gig', id, { from: rows[0].status });
  });
  return adminGet(id);
}

/**
 * Admin chooses up to 3 applications. They are marked shortlisted, the rest "not selected", and the gig is filled.
 * If the gig came from a Get Matched request, the chosen talents become that customer's shortlist.
 */
export async function select(adminId: number, id: number, body: SelectBody): Promise<AdminGig> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, match_request_id, involves_minors FROM gigs WHERE id = ? FOR UPDATE', [id]);
    const gig = rows[0];
    if (!gig) throw new HttpError(404, 'Gig not found', 'gig_not_found');
    if (!['open', 'closed'].includes(gig.status)) throw new HttpError(409, 'Only open or closed gigs can be filled.', 'gig_finished');

    const appIds = body.items.map((i) => i.applicationId);
    const [apps] = await conn.query<RowDataPacket[]>(
      `SELECT a.id, a.talent_id, a.price_paise, a.available FROM gig_applications a JOIN talent_profiles t ON t.id = a.talent_id
        WHERE a.gig_id = ? AND a.id IN (?) AND a.status = 'applied' AND ${PUBLIC_WHERE} FOR UPDATE`,
      [id, appIds],
    );
    if (apps.length !== appIds.length) {
      throw new HttpError(400, 'Choose current applications from talent who are still visible to customers.', 'bad_selection');
    }
    const byId = new Map(apps.map((a) => [Number(a.id), a]));
    // Safety rules (section 21): emergency contact for everyone; police verification for events with children.
    const chosenTalent = apps.map((a) => Number(a.talent_id));
    await assertHaveEmergencyContacts(conn, chosenTalent);
    if (gig.involves_minors) await assertPoliceVerified(conn, chosenTalent);

    await conn.query("UPDATE gig_applications SET status = 'shortlisted' WHERE id IN (?)", [appIds]);
    await conn.execute("UPDATE gig_applications SET status = 'not_selected' WHERE gig_id = ? AND status = 'applied'", [id]);
    await conn.execute("UPDATE gigs SET status = 'filled' WHERE id = ?", [id]);

    if (gig.match_request_id) {
      const [m] = await conn.query<RowDataPacket[]>(
        "SELECT status FROM match_requests WHERE id = ? AND status IN ('new', 'more_requested', 'shortlisted') FOR UPDATE",
        [gig.match_request_id],
      );
      if (m[0]) {
        await conn.execute('DELETE FROM match_shortlist WHERE request_id = ?', [gig.match_request_id]);
        await conn.query('INSERT INTO match_shortlist (request_id, talent_id, note, availability_confirmed, position) VALUES ?', [
          body.items.map((item, pos) => {
            const a = byId.get(item.applicationId)!;
            const quoted = `Quoted ₹${(Number(a.price_paise) / 100).toLocaleString('en-IN')}`;
            return [gig.match_request_id, a.talent_id, item.note ? `${item.note} · ${quoted}` : quoted, a.available ? 1 : 0, pos];
          }),
        ]);
        await conn.execute(
          "UPDATE match_requests SET status = 'shortlisted', shortlisted_at = UTC_TIMESTAMP(), handled_by = ? WHERE id = ?",
          [adminId, gig.match_request_id],
        );
      }
    }
    await audit(conn, adminId, 'gig_select', 'gig', id, { applications: appIds, matchRequestId: gig.match_request_id ?? null });
  });
  return adminGet(id);
}

/**
 * The talent declines a gig for a safety reason, at any time before the event, with no penalty (rules section 21).
 * They leave any shortlist it filled, and a safety report is opened so our team follows up within 1 hour.
 */
export async function declineForSafety(userId: number, gigId: number, reason: string): Promise<{ status: 'declined_safety' }> {
  const [own] = await pool.query<RowDataPacket[]>('SELECT id FROM talent_profiles WHERE user_id = ?', [userId]);
  if (!own[0]) throw new HttpError(404, 'You have not applied to this gig.', 'no_application');
  const talentId = Number(own[0].id);
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT a.id, a.status, g.match_request_id, g.event_date, g.title
         FROM gig_applications a JOIN gigs g ON g.id = a.gig_id
        WHERE a.gig_id = ? AND a.talent_id = ? FOR UPDATE`,
      [gigId, talentId],
    );
    const a = rows[0];
    if (!a || !['applied', 'shortlisted'].includes(a.status)) throw new HttpError(404, 'You have no active application for this gig.', 'no_application');
    await conn.execute("UPDATE gig_applications SET status = 'declined_safety', decline_reason = ? WHERE id = ?", [reason, a.id]);
    if (a.match_request_id) {
      await conn.execute(
        `DELETE s FROM match_shortlist s JOIN match_requests m ON m.id = s.request_id
          WHERE s.request_id = ? AND s.talent_id = ? AND m.status IN ('new', 'more_requested', 'shortlisted')`,
        [a.match_request_id, talentId],
      );
    }
    await openSafetyIncident(conn, {
      reporterId: userId,
      subjectType: 'gig',
      subjectId: gigId,
      description: `Talent declined the gig “${a.title}” for a safety reason: ${reason}`,
    });
    await audit(conn, userId, 'gig_decline_safety', 'gig', gigId, { talentId });
  });
  return { status: 'declined_safety' };
}

export async function counts(): Promise<{ openGigs: number; gigApplications: number }> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT (SELECT COUNT(*) FROM gigs WHERE status = 'open') AS open_n,
            (SELECT COUNT(*) FROM gig_applications a JOIN gigs g ON g.id = a.gig_id WHERE g.status IN ('open', 'closed') AND a.status = 'applied') AS apps_n`,
  );
  return { openGigs: Number(row.open_n), gigApplications: Number(row.apps_n) };
}

