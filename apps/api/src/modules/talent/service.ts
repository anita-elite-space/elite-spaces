// Elite Talent. Keep SQL here, not in routes. Rules: docs/product/elite-talent-business-rules.md
// Golden rule (no direct contact): public functions select ONLY the columns in PUBLIC_COLUMNS, which contain
// no surname, contact details, resume or links to the talent's own social accounts. Admin functions read the rest.
import crypto from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { PUBLIC_TALENT_BADGES, TALENT_BADGES, type AdminTalent, type EventType, type Paginated, type PortfolioItem, type TalentBadge, type TalentEnquiry, type TalentProfile, type TalentStatus, type TalentSummary } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { slugify } from '../owner/service';
import { assertBadgeAllowed } from './verification';
import { assertPoliceVerified } from './safetyBasics';
import { openSafetyIncident } from '../safety/service';
import { publicFile, publicPortfolio } from './portfolio';
import { assertConductAccepted } from '../users/service';
import type {
  AdminTalentQuery,
  EnquiryBody,
  EnquiryUpdateBody,
  TalentAction,
  TalentCreateBody,
  TalentSearchQuery,
  TalentUpdateBody,
  TalentVideosBody,
} from './schema';

/** Enquiries one user can send in 24 hours (across all talent). */
const MAX_ENQUIRIES_PER_DAY = 10;

/** A value bound as an SQL parameter. */
type SqlValue = string | number | boolean | null;

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Constant SQL fragments (no user input). */
const PUBLIC_BADGES_SQL = PUBLIC_TALENT_BADGES.map((b) => `'${b}'`).join(', ');
/** Visible to customers: admin-verified and at least ✅ ID Verified (rules sections 4 and 5). */
export const PUBLIC_WHERE = `t.status = 'verified' AND t.badge IN (${PUBLIC_BADGES_SQL})
  AND NOT EXISTS (SELECT 1 FROM users du WHERE du.id = t.user_id AND du.deletion_requested_at IS NOT NULL)`;

/** Police verification valid today (India date). Constant SQL, no user input. */
export const POLICE_OK_SQL = `(t.police_verified_until IS NOT NULL AND t.police_verified_until >= DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE))`;

export const PUBLIC_COLUMNS = `
  t.id, t.slug, t.stage_name, t.first_name, t.category, t.city, t.headline, t.badge, t.experience_years,
  t.event_types, t.starting_price_paise, ${POLICE_OK_SQL} AS police_verified,
  (SELECT m.id FROM talent_media m WHERE m.talent_id = t.id AND m.kind = 'photo' AND m.status = 'approved'
    ORDER BY m.sort_order, m.id LIMIT 1) AS cover_media_id`;

export const DETAIL_COLUMNS = `${PUBLIC_COLUMNS}, t.bio, t.languages, t.styles, t.travel_cities, t.price_max_paise, t.team_size, t.past_events`;

const ADMIN_COLUMNS = `${DETAIL_COLUMNS}, t.name, t.status, t.status_reason, t.status_changed_at, t.resume_url, t.contact_phone,
  t.contact_email, t.consent_at, t.agreement_version, t.agreement_accepted_at, t.user_id, t.created_at, t.updated_at,
  t.police_verified_until, t.police_note,
  (SELECT COUNT(*) FROM talent_emergency_contacts ec WHERE ec.talent_id = t.id) AS contact_count,
  (SELECT u.phone FROM users u WHERE u.id = t.user_id) AS account_phone,
  (SELECT COUNT(*) FROM talent_videos v WHERE v.talent_id = t.id) AS video_count,
  (SELECT COUNT(*) FROM talent_enquiries e WHERE e.talent_id = t.id) AS enquiry_count`;

export function toSummary(r: RowDataPacket): TalentSummary {
  return {
    id: Number(r.id),
    slug: r.slug,
    stageName: r.stage_name ?? null,
    firstName: r.first_name,
    category: r.category,
    city: r.city,
    headline: r.headline,
    badge: r.badge,
    experienceYears: r.experience_years === null ? null : Number(r.experience_years),
    eventTypes: r.event_types ? (String(r.event_types).split(',') as EventType[]) : [],
    startingPricePaise: r.starting_price_paise === null ? null : Number(r.starting_price_paise),
    coverMediaId: r.cover_media_id === null || r.cover_media_id === undefined ? null : Number(r.cover_media_id),
    policeVerified: Boolean(Number(r.police_verified ?? 0)),
  };
}

const iso = (d: unknown) => (d ? (d as Date).toISOString() : null);

export const toProfile = (r: RowDataPacket, portfolio: PortfolioItem[] = []): TalentProfile => ({
  ...toSummary(r),
  bio: r.bio ?? null,
  languages: r.languages ?? null,
  styles: r.styles ?? null,
  travelCities: r.travel_cities ? String(r.travel_cities).split(',') : [],
  priceMaxPaise: r.price_max_paise === null || r.price_max_paise === undefined ? null : Number(r.price_max_paise),
  teamSize: Number(r.team_size ?? 1),
  pastEvents: r.past_events ?? null,
  portfolio,
});

// ---------------------------------------------------------------- public

export async function search(q: TalentSearchQuery): Promise<Paginated<TalentSummary>> {
  const where = [PUBLIC_WHERE];
  const params: SqlValue[] = [];
  if (q.category) {
    where.push('t.category = ?');
    params.push(q.category);
  }
  if (q.city) {
    where.push('t.city = ?');
    params.push(q.city);
  }
  if (q.eventType) {
    where.push('FIND_IN_SET(?, t.event_types) > 0');
    params.push(q.eventType);
  }
  if (q.q) {
    // Public names only: searching must never match (and so reveal) a surname.
    where.push('(t.stage_name LIKE ? OR t.first_name LIKE ? OR t.headline LIKE ? OR t.languages LIKE ?)');
    params.push(like(q.q), like(q.q), like(q.q), like(q.q));
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${PUBLIC_COLUMNS} FROM talent_profiles t WHERE ${where.join(' AND ')}
      ORDER BY FIELD(t.badge, 'elite', 'pro', 'id_verified'), t.updated_at DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { items: rows.map(toSummary), page: q.page, pageSize: q.pageSize };
}

export async function getPublished(slug: string): Promise<TalentProfile> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${DETAIL_COLUMNS} FROM talent_profiles t WHERE t.slug = ? AND ${PUBLIC_WHERE}`, [slug]);
  if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  return toProfile(rows[0], await publicPortfolio(Number(rows[0].id)));
}

/** A public portfolio file (approved, watermarked) of a talent visible to customers. */
export const publicMediaFile = (slug: string, mediaId: number) => publicFile(slug, mediaId, PUBLIC_WHERE);

/** A signed-in customer asks for this talent. Only admins see it; the talent never gets the customer's contact. */
export async function createEnquiry(userId: number, slug: string, body: EnquiryBody): Promise<{ id: number }> {
  return withTransaction(async (conn) => {
    // Lock the user's row so two quick clicks cannot both pass the limits below.
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    await assertConductAccepted(conn, userId);
    const [talent] = await conn.query<RowDataPacket[]>(`SELECT t.id FROM talent_profiles t WHERE t.slug = ? AND ${PUBLIC_WHERE}`, [slug]);
    if (!talent[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    const talentId = Number(talent[0].id);
    if (body.involvesMinors) await assertPoliceVerified(conn, [talentId]);

    const [[recent]] = await conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total, COALESCE(SUM(talent_id = ?), 0) AS same
         FROM talent_enquiries WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY`,
      [talentId, userId],
    );
    if (Number(recent.same) > 0) {
      throw new HttpError(409, 'You already sent an enquiry for this profile today. Our team will contact you soon.', 'already_enquired');
    }
    if (Number(recent.total) >= MAX_ENQUIRIES_PER_DAY) {
      throw new HttpError(429, 'You have sent many enquiries today. Please try again tomorrow.', 'too_many_enquiries');
    }
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO talent_enquiries
         (talent_id, user_id, event_type, event_date, event_time, duration_minutes, city, venue, guests, involves_minors, budget_paise, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        talentId, userId, body.eventType, body.eventDate, body.eventTime, body.durationMinutes, body.city,
        body.venue ?? null, body.guests ?? null, body.involvesMinors ? 1 : 0, body.budgetPaise ?? null, body.message ?? null,
      ],
    );
    return { id: res.insertId };
  });
}

// ---------------------------------------------------------------- admin: profiles

async function toAdmin(r: RowDataPacket): Promise<AdminTalent> {
  const [videos] = await pool.query<RowDataPacket[]>('SELECT url, title FROM talent_videos WHERE talent_id = ? ORDER BY sort_order, id', [r.id]);
  return {
    ...toProfile(r, await publicPortfolio(Number(r.id))),
    legalName: r.name,
    status: r.status,
    statusReason: r.status_reason ?? null,
    statusChangedAt: iso(r.status_changed_at),
    account: r.user_id ? { id: Number(r.user_id), phone: r.account_phone } : null,
    agreementVersion: r.agreement_version ?? null,
    agreementAcceptedAt: iso(r.agreement_accepted_at),
    resumeUrl: r.resume_url ?? null,
    videos: videos.map((v) => ({ url: v.url, title: v.title ?? null })),
    videoCount: Number(r.video_count),
    contactPhone: r.contact_phone ?? null,
    contactEmail: r.contact_email ?? null,
    consentAt: iso(r.consent_at),
    enquiryCount: Number(r.enquiry_count),
    policeVerifiedUntil: r.police_verified_until ? (r.police_verified_until as Date).toISOString().slice(0, 10) : null,
    policeNote: r.police_note ?? null,
    emergencyContactCount: Number(r.contact_count ?? 0),
    createdAt: (r.created_at as Date).toISOString(),
    updatedAt: (r.updated_at as Date).toISOString(),
  };
}

export async function adminList(q: AdminTalentQuery): Promise<AdminTalent[]> {
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (q.status) {
    where.push('t.status = ?');
    params.push(q.status);
  }
  if (q.q) {
    where.push('(t.name LIKE ? OR t.stage_name LIKE ? OR t.headline LIKE ? OR t.contact_phone LIKE ?)');
    params.push(like(q.q), like(q.q), like(q.q), like(q.q));
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${ADMIN_COLUMNS} FROM talent_profiles t ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY FIELD(t.status, 'submitted', 'under_review') DESC, t.updated_at DESC, t.id DESC LIMIT 200`,
    params,
  );
  return Promise.all(rows.map(toAdmin));
}

export type SqlParam = SqlValue;

export async function adminGet(id: number): Promise<AdminTalent> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${ADMIN_COLUMNS} FROM talent_profiles t WHERE t.id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  return toAdmin(rows[0]);
}

/** API field -> column. Only these can be written. */
/** Page addresses under /talent/ that a profile slug must never take. */
const RESERVED_SLUGS = new Set(['join', 'me', 'new', 'admin', 'search', 'agreement', 'match']);

/** Unique URL slug from the PUBLIC name only (never the legal name, which may contain the surname). */
export async function uniqueTalentSlug(conn: import('mysql2/promise').PoolConnection, publicName: string): Promise<string> {
  const base = slugify(publicName);
  const [taken] = await conn.query<RowDataPacket[]>('SELECT 1 FROM talent_profiles WHERE slug = ?', [base]);
  return taken[0] || RESERVED_SLUGS.has(base) ? `${base}-${crypto.randomBytes(3).toString('hex')}` : base;
}

export const COLUMNS = {
  legalName: 'name',
  stageName: 'stage_name',
  firstName: 'first_name',
  category: 'category',
  city: 'city',
  headline: 'headline',
  bio: 'bio',
  experienceYears: 'experience_years',
  languages: 'languages',
  eventTypes: 'event_types',
  startingPricePaise: 'starting_price_paise',
  resumeUrl: 'resume_url',
  contactPhone: 'contact_phone',
  contactEmail: 'contact_email',
  styles: 'styles',
  travelCities: 'travel_cities',
  priceMaxPaise: 'price_max_paise',
  teamSize: 'team_size',
  pastEvents: 'past_events',
} as const;
export type ColumnKey = keyof typeof COLUMNS;

export const toDb = (key: ColumnKey, value: unknown): SqlValue =>
  key === 'eventTypes' || key === 'travelCities' ? ((value as string[] | null) ?? []).join(',') : ((value ?? null) as SqlValue);

export async function create(adminId: number, body: TalentCreateBody): Promise<AdminTalent> {
  const id = await withTransaction(async (conn) => {
    const slug = await uniqueTalentSlug(conn, body.stageName ?? body.firstName);
    const keys = Object.keys(COLUMNS) as ColumnKey[];
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO talent_profiles (slug, status, created_by, consent_at, ${keys.map((k) => COLUMNS[k]).join(', ')})
       VALUES (?, 'draft', ?, ${body.consent ? 'UTC_TIMESTAMP()' : 'NULL'}, ${keys.map(() => '?').join(', ')})`,
      [slug, adminId, ...keys.map((k) => toDb(k, body[k]))],
    );
    await audit(conn, adminId, 'talent_create', 'talent', res.insertId, { slug });
    return res.insertId;
  });
  return adminGet(id);
}

export async function update(adminId: number, id: number, body: TalentUpdateBody): Promise<AdminTalent> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, consent_at FROM talent_profiles WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    const keys = (Object.keys(body) as (keyof TalentUpdateBody)[]).filter((k): k is ColumnKey => k in COLUMNS);
    const sets = keys.map((k) => `${COLUMNS[k]} = ?`);
    const params = keys.map((k) => toDb(k, body[k]));
    if (body.consent === true && !rows[0].consent_at) sets.push('consent_at = UTC_TIMESTAMP()');
    if (body.consent === false) {
      // Without consent the profile cannot stay public.
      sets.push('consent_at = NULL');
      if (rows[0].status === 'verified') sets.push("status = 'suspended'", "status_reason = 'Consent withdrawn'", 'status_changed_at = UTC_TIMESTAMP()');
    }
    if (sets.length) await conn.execute(`UPDATE talent_profiles SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    await audit(conn, adminId, 'talent_update', 'talent', id, { fields: Object.keys(body) });
  });
  return adminGet(id);
}

export async function replaceVideos(adminId: number, id: number, body: TalentVideosBody): Promise<AdminTalent> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM talent_profiles WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    await conn.execute('DELETE FROM talent_videos WHERE talent_id = ?', [id]);
    if (body.videos.length) {
      await conn.query('INSERT INTO talent_videos (talent_id, url, title, sort_order) VALUES ?', [
        body.videos.map((v, i) => [id, v.url, v.title ?? null, i]),
      ]);
    }
    await audit(conn, adminId, 'talent_videos', 'talent', id, { count: body.videos.length });
  });
  return adminGet(id);
}

/** Allowed status changes (rules section 4). Blocked is final. */
const TRANSITIONS: Record<TalentAction, { from: readonly TalentStatus[]; to: TalentStatus; needsReason: boolean }> = {
  submit: { from: ['draft', 'changes_requested', 'rejected'], to: 'submitted', needsReason: false },
  start_review: { from: ['submitted'], to: 'under_review', needsReason: false },
  verify: { from: ['submitted', 'under_review'], to: 'verified', needsReason: false },
  request_changes: { from: ['submitted', 'under_review'], to: 'changes_requested', needsReason: true },
  reject: { from: ['submitted', 'under_review'], to: 'rejected', needsReason: true },
  suspend: { from: ['verified'], to: 'suspended', needsReason: true },
  reinstate: { from: ['suspended'], to: 'verified', needsReason: false },
  block: { from: ['draft', 'submitted', 'under_review', 'verified', 'rejected', 'changes_requested', 'suspended'], to: 'blocked', needsReason: true },
};

const STATUS_WORDS: Record<TalentStatus, string> = {
  draft: 'a draft', submitted: 'submitted', under_review: 'under review', verified: 'verified', rejected: 'rejected',
  changes_requested: 'waiting for changes', suspended: 'suspended', blocked: 'blocked', closed: 'closed (account deleted)',
};

export async function changeStatus(adminId: number, id: number, action: TalentAction, reason?: string | null): Promise<AdminTalent> {
  const t = TRANSITIONS[action];
  if (t.needsReason && !reason) throw new HttpError(400, 'Please give a reason', 'reason_required');
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, consent_at FROM talent_profiles WHERE id = ? FOR UPDATE', [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    if (!t.from.includes(row.status)) {
      throw new HttpError(409, `This cannot be done while the profile is ${STATUS_WORDS[row.status as TalentStatus]}`, 'invalid_status');
    }
    if ((action === 'verify' || action === 'reinstate') && !row.consent_at) {
      throw new HttpError(400, 'Confirm that the talent agreed to be listed before verifying', 'consent_required');
    }
    await conn.execute('UPDATE talent_profiles SET status = ?, status_reason = ?, status_changed_at = UTC_TIMESTAMP() WHERE id = ?', [t.to, reason ?? null, id]);
    await audit(conn, adminId, `talent_${action}`, 'talent', id, { from: row.status, to: t.to, ...(reason ? { reason } : {}) });
  });
  return adminGet(id);
}

/** Admin sets the verification badge, always with a reason (rules section 5). */
export async function setBadge(adminId: number, id: number, badge: TalentBadge, reason: string): Promise<AdminTalent> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT badge FROM talent_profiles WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
    // Raising a badge needs the matching checks; lowering it is always allowed.
    if (TALENT_BADGES.indexOf(badge) > TALENT_BADGES.indexOf(rows[0].badge)) await assertBadgeAllowed(conn, id, badge);
    await conn.execute('UPDATE talent_profiles SET badge = ? WHERE id = ?', [badge, id]);
    await audit(conn, adminId, 'talent_badge', 'talent', id, { from: rows[0].badge, to: badge, reason });
  });
  return adminGet(id);
}

// ---------------------------------------------------------------- admin: enquiries

const ENQUIRY_SELECT = `
  SELECT e.id, e.event_type, e.event_date, TIME_FORMAT(e.event_time, '%H:%i') AS event_time, e.duration_minutes,
         e.city, e.venue, e.guests, e.involves_minors, e.budget_paise, e.message, e.status, e.admin_note, e.created_at, e.updated_at,
         t.id AS talent_id, COALESCE(t.stage_name, t.first_name) AS talent_display, t.name AS talent_legal,
         t.slug AS talent_slug, t.category AS talent_category,
         u.id AS user_id, u.name AS user_name, u.phone AS user_phone
    FROM talent_enquiries e
    JOIN talent_profiles t ON t.id = e.talent_id
    JOIN users u ON u.id = e.user_id`;

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toEnquiry(r: RowDataPacket): TalentEnquiry {
  return {
    id: Number(r.id),
    talent: { id: Number(r.talent_id), displayName: r.talent_display, legalName: r.talent_legal, slug: r.talent_slug, category: r.talent_category },
    user: { id: Number(r.user_id), name: r.user_name, phone: r.user_phone },
    eventType: r.event_type,
    // DATE columns come back as JS dates at UTC midnight (pool timezone 'Z').
    eventDate: r.event_date ? (r.event_date as Date).toISOString().slice(0, 10) : null,
    eventTime: r.event_time ?? null,
    durationMinutes: num(r.duration_minutes),
    city: r.city ?? null,
    venue: r.venue ?? null,
    guests: num(r.guests),
    involvesMinors: Boolean(r.involves_minors),
    budgetPaise: num(r.budget_paise),
    message: r.message ?? null,
    status: r.status,
    adminNote: r.admin_note ?? null,
    createdAt: (r.created_at as Date).toISOString(),
    updatedAt: (r.updated_at as Date).toISOString(),
  };
}

export async function listEnquiries(status?: string): Promise<TalentEnquiry[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ENQUIRY_SELECT} ${status ? 'WHERE e.status = ?' : ''} ORDER BY e.status = 'new' DESC, e.created_at DESC LIMIT 200`,
    status ? [status] : [],
  );
  return rows.map(toEnquiry);
}

export async function updateEnquiry(adminId: number, id: number, body: EnquiryUpdateBody): Promise<TalentEnquiry> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT status, user_id, talent_id FROM talent_enquiries WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Enquiry not found', 'enquiry_not_found');
    // The talent declined for a safety reason: no penalty, and the safety team follows up (rules section 21).
    if (body.status === 'talent_declined' && rows[0].status !== 'talent_declined') {
      if (!body.adminNote) throw new HttpError(400, 'Add the talent’s safety reason in the note.', 'reason_required');
      await openSafetyIncident(conn, {
        reporterId: adminId,
        subjectType: 'general',
        subjectId: null,
        accusedUserId: Number(rows[0].user_id),
        description: `Talent declined enquiry #${id} for a safety reason: ${body.adminNote}`,
      });
    }
    const sets = ['handled_by = ?'];
    const params: SqlValue[] = [adminId];
    if (body.status !== undefined) {
      sets.push('status = ?');
      params.push(body.status);
    }
    if (body.adminNote !== undefined) {
      sets.push('admin_note = ?');
      params.push(body.adminNote);
    }
    await conn.execute(`UPDATE talent_enquiries SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    await audit(conn, adminId, 'enquiry_update', 'talent_enquiry', id, { from: rows[0].status, ...body });
  });
  const [rows] = await pool.query<RowDataPacket[]>(`${ENQUIRY_SELECT} WHERE e.id = ?`, [id]);
  return toEnquiry(rows[0]);
}

export async function counts(): Promise<{ publishedTalent: number; newEnquiries: number; talentToReview: number }> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT (SELECT COUNT(*) FROM talent_profiles t WHERE ${PUBLIC_WHERE}) AS published,
            (SELECT COUNT(*) FROM talent_profiles WHERE status IN ('submitted', 'under_review')) AS to_review,
            (SELECT COUNT(*) FROM talent_enquiries WHERE status = 'new') AS fresh`,
  );
  return { publishedTalent: Number(row.published), newEnquiries: Number(row.fresh), talentToReview: Number(row.to_review) };
}
