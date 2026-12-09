// Safety: Report a problem and incidents (docs/product/elite-talent-business-rules.md section 21).
// - Reports are reviewed within 1 hour (safety) or 24 hours (others): due_at.
// - The reporter is confidential: only safety admins (safety.manage) ever see who reported.
// - Starting an investigation suspends the accused at once (talent hidden; customer account cannot sign in).
// - Every step goes to incident_events (the incident's timeline) and audit_log.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MAX_REPORTS_PER_DAY,
  REPORT_REVIEW_HOURS,
  SAFETY_REVIEW_HOURS,
  type AdminIncident,
  type IncidentEvent,
  type MyReport,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { phoneFingerprint } from '../../utils/phoneHash';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { cleanImage, detectType, isImage } from '../../utils/uploads';
import type { ReportBody, ResolveBody } from './schema';

const OPEN = "('open', 'investigating')";

/** Works out who/what a report is about. Returns the people to suspend if an investigation starts. */
async function resolveSubject(conn: PoolConnection, reporterId: number, body: ReportBody) {
  let accusedTalentId: number | null = null;
  let accusedUserId: number | null = null;
  const id = body.subjectId ?? null;
  if (body.subjectType === 'talent' || body.subjectType === 'showcase_video') {
    const [rows] = await conn.query<RowDataPacket[]>(
      body.subjectType === 'talent'
        ? 'SELECT t.id, t.user_id FROM talent_profiles t WHERE t.id = ?'
        : "SELECT t.id, t.user_id FROM talent_media m JOIN talent_profiles t ON t.id = m.talent_id WHERE m.id = ? AND m.kind = 'video'",
      [id],
    );
    if (!rows[0]) throw new HttpError(404, 'We could not find what you are reporting.', 'subject_not_found');
    accusedTalentId = Number(rows[0].id);
    accusedUserId = rows[0].user_id ? Number(rows[0].user_id) : null;
  } else if (body.subjectType === 'gig') {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM gigs WHERE id = ?', [id]);
    if (!rows[0]) throw new HttpError(404, 'We could not find what you are reporting.', 'subject_not_found');
  } else if (body.subjectType === 'match_request') {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM match_requests WHERE id = ? AND user_id = ?', [id, reporterId]);
    if (!rows[0]) throw new HttpError(404, 'We could not find what you are reporting.', 'subject_not_found');
  }
  if (accusedUserId === reporterId) throw new HttpError(400, 'You cannot report yourself.', 'self_report');
  return { accusedTalentId, accusedUserId };
}

async function addEvent(conn: PoolConnection, incidentId: number, actorId: number | null, kind: IncidentEvent['kind'], note: string | null) {
  await conn.execute('INSERT INTO incident_events (incident_id, actor_id, kind, note) VALUES (?, ?, ?, ?)', [incidentId, actorId, kind, note]);
}

/**
 * Opens a 🚨 safety incident from inside another action (e.g. a talent declining a gig for safety),
 * so the safety team follows up within 1 hour. Runs in the caller's transaction.
 */
export async function openSafetyIncident(
  conn: PoolConnection,
  i: { reporterId: number; subjectType: 'gig' | 'general' | 'talent'; subjectId: number | null; accusedUserId?: number | null; accusedTalentId?: number | null; description: string },
): Promise<number> {
  const [res] = await conn.execute<ResultSetHeader>(
    `INSERT INTO incidents (reporter_id, category, subject_type, subject_id, accused_user_id, accused_talent_id, description, due_at)
     VALUES (?, 'safety', ?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL ? HOUR)`,
    [i.reporterId, i.subjectType, i.subjectId, i.accusedUserId ?? null, i.accusedTalentId ?? null, i.description.slice(0, 4000), SAFETY_REVIEW_HOURS],
  );
  await addEvent(conn, res.insertId, i.reporterId, 'reported', null);
  await audit(conn, i.reporterId, 'report_create', 'incident', res.insertId, { category: 'safety', subject: i.subjectType, automatic: true });
  return res.insertId;
}

// ---------------------------------------------------------------- reporting (any signed-in user)

export async function createReport(reporterId: number, body: ReportBody, filePaths: string[]): Promise<{ id: number }> {
  // Evidence: images only; re-encoded to strip EXIF/GPS before storage.
  const cleaned: string[] = [];
  try {
    for (const p of filePaths) {
      if (!isImage(await detectType(p))) throw new HttpError(400, 'Evidence must be photos or screenshots (JPG or PNG).', 'bad_file_type');
      cleaned.push(await cleanImage(p, 2400));
    }
    const isSafety = body.category === 'safety';
    const due = new Date(Date.now() + (isSafety ? SAFETY_REVIEW_HOURS : REPORT_REVIEW_HOURS) * 3_600_000);
    const keys: string[] = [];
    try {
      return await withTransaction(async (conn) => {
        await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [reporterId]);
        const [[recent]] = await conn.query<RowDataPacket[]>(
          'SELECT COUNT(*) AS n FROM incidents WHERE reporter_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY',
          [reporterId],
        );
        if (Number(recent.n) >= MAX_REPORTS_PER_DAY) {
          throw new HttpError(429, 'You have sent many reports today. For an emergency, call 112.', 'too_many_reports');
        }
        const { accusedTalentId, accusedUserId } = await resolveSubject(conn, reporterId, body);
        const [res] = await conn.execute<ResultSetHeader>(
          `INSERT INTO incidents (reporter_id, category, subject_type, subject_id, accused_user_id, accused_talent_id, description, due_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [reporterId, body.category, body.subjectType, body.subjectId ?? null, accusedUserId, accusedTalentId, body.description, due],
        );
        const id = res.insertId;
        for (const c of cleaned) {
          const key = `incidents/${id}/${crypto.randomUUID()}.jpg`;
          await storage.putFile(key, c, 'image/jpeg');
          keys.push(key);
          await conn.execute('INSERT INTO incident_files (incident_id, storage_key, mime_type, size_bytes) VALUES (?, ?, ?, ?)', [
            id, key, 'image/jpeg', (await fsp.stat(c)).size,
          ]);
        }
        await addEvent(conn, id, reporterId, 'reported', null);
        // The audit log records that a report exists, not the reporter's words.
        await audit(conn, reporterId, 'report_create', 'incident', id, { category: body.category, subject: body.subjectType });
        return { id };
      });
    } catch (err) {
      await Promise.all(keys.map((k) => storage.remove(k).catch(() => {})));
      throw err;
    }
  } finally {
    await Promise.all(cleaned.map((c) => fsp.rm(c, { force: true })));
  }
}

const SUBJECT_LABEL_SQL = `CASE i.subject_type
    WHEN 'talent' THEN (SELECT COALESCE(t.stage_name, t.first_name) FROM talent_profiles t WHERE t.id = i.accused_talent_id)
    WHEN 'showcase_video' THEN (SELECT COALESCE(t.stage_name, t.first_name) FROM talent_profiles t WHERE t.id = i.accused_talent_id)
    WHEN 'gig' THEN (SELECT g.title FROM gigs g WHERE g.id = i.subject_id)
    WHEN 'match_request' THEN CONCAT('Match request #', i.subject_id)
    ELSE NULL END`;

/** The reporter's own reports: status only (never the outcome against someone else). */
export async function myReports(userId: number): Promise<MyReport[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT i.id, i.category, i.subject_type, i.status, i.created_at, ${SUBJECT_LABEL_SQL} AS subject_label
       FROM incidents i WHERE i.reporter_id = ? ORDER BY i.id DESC LIMIT 100`,
    [userId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    category: r.category,
    subjectType: r.subject_type,
    subjectLabel: r.subject_label ?? null,
    status: r.status === 'open' ? 'received' : r.status === 'investigating' ? 'under_review' : 'resolved',
    createdAt: (r.created_at as Date).toISOString(),
  }));
}

// ---------------------------------------------------------------- safety team

const ADMIN_SELECT = `
  SELECT i.*, ${SUBJECT_LABEL_SQL} AS subject_label,
         (i.status <> 'resolved' AND i.due_at < UTC_TIMESTAMP()) AS overdue,
         r.name AS reporter_name, r.phone AS reporter_phone,
         au.name AS accused_name, au.phone AS accused_phone, au.suspended_at AS accused_suspended, au.is_active AS accused_active,
         t.id AS talent_id, COALESCE(t.stage_name, t.first_name) AS talent_display, t.name AS talent_legal, t.slug AS talent_slug, t.status AS talent_status
    FROM incidents i
    JOIN users r ON r.id = i.reporter_id
    LEFT JOIN users au ON au.id = i.accused_user_id
    LEFT JOIN talent_profiles t ON t.id = i.accused_talent_id`;

async function toAdmin(r: RowDataPacket, withDetails: boolean): Promise<AdminIncident> {
  let files: AdminIncident['files'] = [];
  let events: IncidentEvent[] = [];
  if (withDetails) {
    const [f] = await pool.query<RowDataPacket[]>('SELECT id, mime_type, size_bytes FROM incident_files WHERE incident_id = ? ORDER BY id', [r.id]);
    files = f.map((x) => ({ id: Number(x.id), mimeType: x.mime_type, sizeBytes: Number(x.size_bytes) }));
    const [e] = await pool.query<RowDataPacket[]>(
      `SELECT e.id, e.kind, e.note, e.created_at, COALESCE(u.name, u.phone) AS actor
         FROM incident_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.incident_id = ? ORDER BY e.id`,
      [r.id],
    );
    events = e.map((x) => ({ id: Number(x.id), kind: x.kind, note: x.note ?? null, actor: x.actor ?? null, createdAt: (x.created_at as Date).toISOString() }));
  }
  return {
    id: Number(r.id),
    category: r.category,
    isSafety: r.category === 'safety',
    subjectType: r.subject_type,
    subjectId: r.subject_id === null ? null : Number(r.subject_id),
    subjectLabel: r.subject_label ?? null,
    reporter: { id: Number(r.reporter_id), name: r.reporter_name ?? null, phone: r.reporter_phone },
    accusedUser: r.accused_user_id
      ? { id: Number(r.accused_user_id), name: r.accused_name ?? null, phone: r.accused_phone, suspended: Boolean(r.accused_suspended), banned: !r.accused_active }
      : null,
    accusedTalent: r.talent_id
      ? { id: Number(r.talent_id), displayName: r.talent_display, legalName: r.talent_legal, slug: r.talent_slug, status: r.talent_status }
      : null,
    description: r.description,
    status: r.status,
    outcome: r.outcome ?? null,
    policeReferred: Boolean(r.police_referred),
    dueAt: (r.due_at as Date).toISOString(),
    overdue: Boolean(Number(r.overdue)),
    resolvedAt: r.resolved_at ? (r.resolved_at as Date).toISOString() : null,
    createdAt: (r.created_at as Date).toISOString(),
    files,
    events,
  };
}

export async function adminList(status?: string): Promise<AdminIncident[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ADMIN_SELECT} ${status ? 'WHERE i.status = ?' : ''}
      ORDER BY i.status = 'resolved', i.category = 'safety' DESC, i.due_at ASC LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map((r) => toAdmin(r, false)));
}

export async function adminGet(id: number): Promise<AdminIncident> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE i.id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Incident not found', 'incident_not_found');
  return toAdmin(rows[0], true);
}

async function lockIncident(conn: PoolConnection, id: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM incidents WHERE id = ? FOR UPDATE', [id]);
  if (!rows[0]) throw new HttpError(404, 'Incident not found', 'incident_not_found');
  return rows[0];
}

export async function addNote(adminId: number, id: number, note: string): Promise<AdminIncident> {
  await withTransaction(async (conn) => {
    const i = await lockIncident(conn, id);
    if (i.status === 'resolved') throw new HttpError(409, 'This incident is resolved.', 'incident_resolved');
    await addEvent(conn, id, adminId, 'note', note);
    await audit(conn, adminId, 'incident_note', 'incident', id);
  });
  return adminGet(id);
}

/** Starts an investigation: the accused is suspended at once (rules section 21). */
export async function investigate(adminId: number, id: number, note: string): Promise<AdminIncident> {
  await withTransaction(async (conn) => {
    const i = await lockIncident(conn, id);
    if (i.status !== 'open') throw new HttpError(409, 'An investigation has already started or the incident is resolved.', 'invalid_status');
    let talentBefore: string | null = null;
    if (i.accused_talent_id) {
      const [[t]] = await conn.query<RowDataPacket[]>('SELECT status FROM talent_profiles WHERE id = ? FOR UPDATE', [i.accused_talent_id]);
      talentBefore = t.status;
      if (t.status === 'verified') {
        await conn.execute(
          "UPDATE talent_profiles SET status = 'suspended', status_reason = 'Under safety review', status_changed_at = UTC_TIMESTAMP() WHERE id = ?",
          [i.accused_talent_id],
        );
      }
    }
    if (i.accused_user_id) {
      await conn.execute('UPDATE users SET suspended_at = COALESCE(suspended_at, UTC_TIMESTAMP()) WHERE id = ?', [i.accused_user_id]);
      await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [i.accused_user_id]);
    }
    await conn.execute("UPDATE incidents SET status = 'investigating', talent_status_before = ?, handled_by = ? WHERE id = ?", [talentBefore, adminId, id]);
    await addEvent(conn, id, adminId, 'investigation_started', note);
    await audit(conn, adminId, 'incident_investigate', 'incident', id, { accusedUserId: i.accused_user_id, accusedTalentId: i.accused_talent_id });
  });
  return adminGet(id);
}

/**
 * Resolves an incident. "no_action" and "warning" lift the suspension (unless another investigation about the same
 * person is still open); "permanent_ban" blocks the talent, deactivates the account and fingerprints the phone
 * so a banned talent cannot register again.
 */
export async function resolve(adminId: number, id: number, body: ResolveBody): Promise<AdminIncident> {
  await withTransaction(async (conn) => {
    const i = await lockIncident(conn, id);
    if (i.status === 'resolved') throw new HttpError(409, 'This incident is already resolved.', 'incident_resolved');

    if (body.outcome === 'permanent_ban') {
      if (i.accused_talent_id) {
        await conn.execute(
          "UPDATE talent_profiles SET status = 'blocked', status_reason = 'Banned after a safety review', status_changed_at = UTC_TIMESTAMP() WHERE id = ?",
          [i.accused_talent_id],
        );
      }
      if (i.accused_user_id) {
        const [[u]] = await conn.query<RowDataPacket[]>('SELECT phone FROM users WHERE id = ?', [i.accused_user_id]);
        await conn.execute('UPDATE users SET is_active = 0 WHERE id = ?', [i.accused_user_id]);
        await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [i.accused_user_id]);
        if (i.accused_talent_id) await conn.execute('INSERT IGNORE INTO blocked_talent_phones (phone_hash) VALUES (?)', [phoneFingerprint(u.phone)]);
      }
    } else if (i.status === 'investigating') {
      // Lift this investigation's suspension, unless another open investigation still needs it.
      if (i.accused_talent_id && i.talent_status_before === 'verified') {
        const [[other]] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM incidents WHERE accused_talent_id = ? AND status = 'investigating' AND id <> ?`,
          [i.accused_talent_id, id],
        );
        if (Number(other.n) === 0) {
          await conn.execute(
            "UPDATE talent_profiles SET status = 'verified', status_reason = NULL, status_changed_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'suspended'",
            [i.accused_talent_id],
          );
        }
      }
      if (i.accused_user_id) {
        const [[other]] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM incidents WHERE accused_user_id = ? AND status = 'investigating' AND id <> ?`,
          [i.accused_user_id, id],
        );
        if (Number(other.n) === 0) await conn.execute('UPDATE users SET suspended_at = NULL WHERE id = ?', [i.accused_user_id]);
      }
    }
    await conn.execute(
      "UPDATE incidents SET status = 'resolved', outcome = ?, police_referred = ?, resolved_at = UTC_TIMESTAMP(), handled_by = ? WHERE id = ?",
      [body.outcome, body.policeReferred ? 1 : 0, adminId, id],
    );
    await addEvent(conn, id, adminId, 'resolved', `${body.outcome}${body.policeReferred ? ' · referred to police' : ''}: ${body.note}`);
    await audit(conn, adminId, 'incident_resolve', 'incident', id, { outcome: body.outcome, policeReferred: body.policeReferred });
  });
  return adminGet(id);
}

/** An evidence image, for the safety team only. Every view is logged. */
export async function evidenceFile(adminId: number, fileId: number, rangeHeader: string | undefined): Promise<StoredFileInfo> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id, incident_id, storage_key, mime_type, size_bytes FROM incident_files WHERE id = ?', [fileId]);
  if (!rows[0]) throw new HttpError(404, 'File not found', 'file_not_found');
  if (!rangeHeader || /^bytes=0-/.test(rangeHeader)) {
    await audit(pool, adminId, 'incident_file_view', 'incident', Number(rows[0].incident_id), { fileId });
  }
  return { key: rows[0].storage_key, mimeType: rows[0].mime_type, sizeBytes: Number(rows[0].size_bytes) };
}

export async function counts(): Promise<{ openIncidents: number; overdueIncidents: number }> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS open_n, COALESCE(SUM(due_at < UTC_TIMESTAMP()), 0) AS overdue_n FROM incidents WHERE status IN ${OPEN}`,
  );
  return { openIncidents: Number(row.open_n), overdueIncidents: Number(row.overdue_n) };
}
