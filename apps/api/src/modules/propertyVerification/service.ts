// Owner & property verification (decisions 2026-12-12):
// - The owner uploads: ID (front, back optional; only type + last 4 kept as data), proof the space is theirs
//   (Index II or sale deed if they own it; rent agreement + owner's NOC if they rent it), an electricity bill
//   from the last 3 months and optionally a 30-90 s walkthrough video starting at the building name or signboard.
// - Our team (permission properties.verify) checks the documents, visits every space, ticks the checklist and
//   verifies or sends back with reasons. A space cannot go live until verified.
// - Files are private: only properties.verify admins can open them and every opening is audited. Owners see which
//   documents are in, never anyone else's. Files are deleted 90 days after a space closes and with the account.
// - Spaces that were already live get 14 days; the daily job pauses them after that.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  PROPERTY_CHECKLIST,
  PROPERTY_DOC_LABELS,
  PROPERTY_DOC_RETENTION_DAYS,
  PROPERTY_GRACE_DAYS,
  PROPERTY_REASON_LABELS,
  SEND_BACK_REASON_LABELS,
  type SendBackReason,
  WALKTHROUGH_MAX_SECONDS,
  WALKTHROUGH_MIN_SECONDS,
  type AdminPropertyVerification,
  type OwnershipType,
  type OwnerPropertyVerification,
  type PropertyChecklistItem,
  type PropertyFileKind,
  type PropertyIdType,
  type PropertyReason,
  type PropertyVerificationStatus,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import type { StoredFileInfo } from '../../utils/sendStoredFile';
import { cleanImage, detectType, EXTENSION, isImage, isVideo, videoDurationSeconds, type DetectedType } from '../../utils/uploads';
import { notify, notifyAdmins, notifySpace } from '../notifications/service';
import { addReviewEntry, assertComplete, assertNotClosed, scopedSpace, type SpaceScope } from '../owner/service';
import { DETAIL_COLUMNS } from '../spaces/service';

type Db = PoolConnection | typeof pool;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const json = <T>(v: unknown, fallback: T): T => (v == null ? fallback : ((typeof v === 'string' ? JSON.parse(v) : v) as T));

/** Documents still needed before the owner can send them (depends on owning or renting). */
function missingKinds(uploaded: Set<string>, ownership: OwnershipType | null, idType: string | null, idLast4: string | null): PropertyFileKind[] {
  const missing: PropertyFileKind[] = [];
  if (!uploaded.has('id_front') || !idType || !idLast4) missing.push('id_front');
  if (ownership === 'rents') {
    if (!uploaded.has('rent_agreement')) missing.push('rent_agreement');
    if (!uploaded.has('noc')) missing.push('noc');
  } else if (!uploaded.has('index_ii') && !uploaded.has('sale_deed')) {
    missing.push('index_ii');
  }
  if (!uploaded.has('electricity_bill')) missing.push('electricity_bill');
  return missing;
}

async function row(db: Db, spaceId: number): Promise<RowDataPacket | null> {
  const [rows] = await db.query<RowDataPacket[]>('SELECT * FROM space_verifications WHERE space_id = ?', [spaceId]);
  return rows[0] ?? null;
}

async function currentFiles(db: Db, spaceId: number) {
  const [files] = await db.query<RowDataPacket[]>(
    'SELECT id, kind, mime_type, size_bytes, duration_seconds, created_at FROM space_verification_files WHERE space_id = ? AND replaced = 0 ORDER BY id',
    [spaceId],
  );
  return files;
}

/** The owner's view of a space's verification (also used inside the owner/admin space views). */
export async function ownerView(db: Db, spaceId: number): Promise<OwnerPropertyVerification> {
  const r = await row(db, spaceId);
  const files = await currentFiles(db, spaceId);
  const kinds = new Set(files.filter((f) => f.kind !== 'visit_photo').map((f) => String(f.kind)));
  const latest = new Map<string, { at: Date; id: number }>();
  for (const f of files) if (f.kind !== 'visit_photo') latest.set(f.kind, { at: f.created_at as Date, id: Number(f.id) });
  const status = (r?.status ?? 'not_started') as PropertyVerificationStatus;
  const [[space]] = await db.query<RowDataPacket[]>('SELECT status FROM spaces WHERE id = ?', [spaceId]);
  const ownership = (r?.ownership ?? null) as OwnershipType | null;
  return {
    status,
    idType: (r?.id_type ?? null) as PropertyIdType | null,
    idLast4: r?.id_last4 ?? null,
    ownership,
    uploaded: [...latest].map(([kind, f]) => ({ kind: kind as PropertyFileKind, uploadedAt: f.at.toISOString(), fileId: f.id })),
    editable: EDITABLE.includes(status),
    sendSeparately: space?.status !== 'draft' || status === 'changes_requested',
    missing: missingKinds(kinds, ownership, r?.id_type ?? null, r?.id_last4 ?? null),
    reasons: json<PropertyReason[]>(r?.reasons, []),
    reviewNote: r?.review_note ?? null,
    submittedAt: iso(r?.submitted_at),
    verifiedAt: iso(r?.verified_at),
    deadlineAt: r?.status === 'verified' ? null : iso(r?.deadline_at),
  };
}

export async function isVerified(db: Db, spaceId: number): Promise<boolean> {
  return (await row(db, spaceId))?.status === 'verified';
}

// ---------------------------------------------------------------- owner uploads and sending

export interface DocFields {
  idType?: PropertyIdType;
  idLast4?: string;
  ownership?: OwnershipType;
}

const IMAGE_OR_PDF = (t: DetectedType | null) => isImage(t) || t === 'application/pdf';

async function storeOne(spaceId: number, kind: PropertyFileKind, filePath: string) {
  const type = await detectType(filePath);
  const video = kind === 'walkthrough';
  if (video ? !isVideo(type) : !IMAGE_OR_PDF(type)) {
    throw new HttpError(400, video ? 'The walkthrough must be a video (MP4, MOV or WebM).' : 'Documents must be a photo (JPG, PNG, WebP) or a PDF.', 'bad_file_type');
  }
  let source = filePath;
  let mime = type!;
  let duration: number | null = null;
  if (isImage(type)) {
    source = await cleanImage(filePath); // re-encoded, hidden location data removed
    mime = 'image/jpeg';
  } else if (video) {
    duration = await videoDurationSeconds(filePath);
    if (duration === null) throw new HttpError(400, 'The walkthrough video could not be read.', 'bad_video');
    if (duration < WALKTHROUGH_MIN_SECONDS || duration > WALKTHROUGH_MAX_SECONDS + 1) {
      throw new HttpError(400, `The walkthrough video must be ${WALKTHROUGH_MIN_SECONDS} to ${WALKTHROUGH_MAX_SECONDS} seconds long.`, 'bad_video_length');
    }
  }
  try {
    const { size } = await fsp.stat(source);
    const key = `verification/${spaceId}/${kind}/${crypto.randomUUID()}.${EXTENSION[mime]}`;
    await storage.putFile(key, source, mime);
    return { kind, key, mime, size, duration };
  } finally {
    if (source !== filePath) await fsp.rm(source, { force: true });
  }
}

const EDITABLE: PropertyVerificationStatus[] = ['not_started', 'changes_requested'];

/** Owner uploads some documents and/or sets the ID type, last 4 digits and owning/renting. Older files of the same kind are replaced. */
export async function uploadDocs(scope: SpaceScope, spaceId: number, fields: DocFields, files: Partial<Record<PropertyFileKind, string>>): Promise<void> {
  // Access and state first, then the (slow) file work, then record it.
  await assertEditable(pool, scope, spaceId, false);
  const stored: Awaited<ReturnType<typeof storeOne>>[] = [];
  try {
    for (const [kind, path] of Object.entries(files) as [PropertyFileKind, string][]) {
      if (kind === 'visit_photo') continue;
      stored.push(await storeOne(spaceId, kind, path));
    }
    await withTransaction(async (conn) => {
      await assertEditable(conn, scope, spaceId, true);
      await conn.execute('INSERT IGNORE INTO space_verifications (space_id) VALUES (?)', [spaceId]);
      const sets: string[] = [];
      const params: string[] = [];
      for (const [column, value] of [['id_type', fields.idType], ['id_last4', fields.idLast4], ['ownership', fields.ownership]] as const) {
        if (value) {
          sets.push(`${column} = ?`);
          params.push(value);
        }
      }
      if (sets.length) await conn.execute(`UPDATE space_verifications SET ${sets.join(', ')} WHERE space_id = ?`, [...params, spaceId]);
      if (stored.length) {
        await conn.query('UPDATE space_verification_files SET replaced = 1 WHERE space_id = ? AND kind IN (?) AND replaced = 0', [spaceId, stored.map((s) => s.kind)]);
        await conn.query(
          'INSERT INTO space_verification_files (space_id, kind, storage_key, mime_type, size_bytes, duration_seconds, uploaded_by) VALUES ?',
          [stored.map((s) => [spaceId, s.kind, s.key, s.mime, s.size, s.duration, scope.actorId])],
        );
      }
      await audit(conn, scope.actorId, 'property_docs_upload', 'space', spaceId, { kinds: stored.map((s) => s.kind), fields: Object.keys(fields) });
    });
  } catch (err) {
    await Promise.all(stored.map((s) => storage.remove(s.key).catch(() => {})));
    throw err;
  }
}

async function assertEditable(db: Db, scope: SpaceScope, spaceId: number, lock: boolean) {
  assertNotClosed(await scopedSpace(db as PoolConnection, scope, spaceId, lock));
  const r = await row(db, spaceId);
  const status = (r?.status ?? 'not_started') as PropertyVerificationStatus;
  if (!EDITABLE.includes(status)) {
    throw new HttpError(409, status === 'verified' ? 'This space is already verified.' : 'Your documents are with our team. You can change them if we ask for anything.', 'verification_locked');
  }
}

/**
 * The card's own "Send": only for spaces that are already live (older spaces with the 14-day deadline) or when our
 * team sent the documents back. A new (draft) space sends its documents with "Send for review" (sendWithSpace).
 */
export async function submit(scope: SpaceScope, spaceId: number): Promise<void> {
  await withTransaction(async (conn) => {
    await assertEditable(conn, scope, spaceId, true);
    const v = await ownerView(conn, spaceId);
    if (!v.sendSeparately) {
      throw new HttpError(409, 'Your documents are sent together with your space when you press Send for review.', 'send_with_space');
    }
    if (v.missing.length) throw new HttpError(400, 'Please add every required document first.', 'documents_missing');
    await sendToTeam(conn, scope.actorId, spaceId);
  });
}

/**
 * Called inside "Send for review" (same transaction): sends the documents unless they are already with our team
 * or verified. Refuses if a document is missing or the owner did not declare them correct.
 */
export async function sendWithSpace(conn: PoolConnection, actorId: number, spaceId: number, declared: boolean): Promise<void> {
  const status = ((await row(conn, spaceId))?.status ?? 'not_started') as PropertyVerificationStatus;
  if (status === 'submitted' || status === 'verified') return;
  const v = await ownerView(conn, spaceId);
  if (v.missing.length) {
    throw new HttpError(400, `Upload your verification documents first: ${v.missing.map((k) => PROPERTY_DOC_LABELS[k]).join(', ')}.`, 'documents_missing');
  }
  if (!declared) throw new HttpError(400, 'Please confirm that all the documents you provided are correct.', 'declaration_required');
  await sendToTeam(conn, actorId, spaceId);
}

async function sendToTeam(conn: PoolConnection, actorId: number, spaceId: number): Promise<void> {
  // The owner declared that all the documents are correct; recorded with the time.
  await conn.execute(
    "UPDATE space_verifications SET status = 'submitted', submitted_at = UTC_TIMESTAMP(), declared_at = UTC_TIMESTAMP(), reasons = NULL, review_note = NULL WHERE space_id = ?",
    [spaceId],
  );
  await audit(conn, actorId, 'property_submit', 'space', spaceId, { declaration: true });
  const [[s]] = await conn.query<RowDataPacket[]>('SELECT name FROM spaces WHERE id = ?', [spaceId]);
  await notifyAdmins(conn, 'properties.verify', {
    kind: 'property_submitted',
    title: 'Documents to verify',
    body: `The owner of "${s.name}" sent their ID and property documents. Please check them and plan the site visit.`,
    link: `/admin/properties/${spaceId}`,
  });
}

/** The owner opens one of their own current documents (not our site-visit photos). Audited. */
export async function openOwnerFile(scope: SpaceScope, spaceId: number, fileId: number): Promise<StoredFileInfo> {
  await scopedSpace(pool as unknown as PoolConnection, scope, spaceId, false);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT kind, storage_key, mime_type, size_bytes FROM space_verification_files WHERE id = ? AND space_id = ? AND replaced = 0 AND kind <> 'visit_photo'",
    [fileId, spaceId],
  );
  const f = rows[0];
  if (!f) throw new HttpError(404, 'File not found', 'file_not_found');
  await audit(pool, scope.actorId, 'property_doc_view_owner', 'space', spaceId, { file: fileId, kind: f.kind });
  return { key: f.storage_key, mimeType: f.mime_type, sizeBytes: Number(f.size_bytes) };
}

// ---------------------------------------------------------------- admin (properties.verify)

const ADMIN_SELECT = `
  SELECT s.id AS space_id, s.name AS space_name, s.status AS space_status, s.address, s.locality, s.owner_id,
         u.name AS owner_name, RIGHT(u.phone, 4) AS owner_last4, v.*, vb.name AS verified_by_name
    FROM spaces s
    JOIN users u ON u.id = s.owner_id
    LEFT JOIN space_verifications v ON v.space_id = s.id
    LEFT JOIN users vb ON vb.id = v.verified_by`;

async function toAdmin(r: RowDataPacket): Promise<AdminPropertyVerification> {
  const spaceId = Number(r.space_id);
  const files = await currentFiles(pool, spaceId);
  return {
    ...(await ownerView(pool, spaceId)),
    spaceId,
    spaceName: r.space_name,
    spaceStatus: r.space_status,
    address: r.address,
    locality: r.locality,
    owner: { id: Number(r.owner_id), name: r.owner_name ?? null, phoneLast4: r.owner_last4 },
    files: files.map((f) => ({
      id: Number(f.id), kind: f.kind, mimeType: f.mime_type, sizeBytes: Number(f.size_bytes),
      durationSeconds: f.duration_seconds === null ? null : Number(f.duration_seconds), uploadedAt: (f.created_at as Date).toISOString(),
    })),
    checklist: json<PropertyChecklistItem[]>(r.checklist, []),
    visit: { date: r.visit_date ? (r.visit_date instanceof Date ? r.visit_date.toISOString().slice(0, 10) : String(r.visit_date).slice(0, 10)) : null, by: r.visit_by ?? null, notes: r.visit_notes ?? null },
    verifiedBy: r.verified_by_name ?? null,
    declaredAt: r.declared_at ? (r.declared_at as Date).toISOString() : null,
  };
}

export async function adminList(status?: PropertyVerificationStatus): Promise<AdminPropertyVerification[]> {
  const where = status === 'not_started' ? '(v.status IS NULL OR v.status = ?)' : status ? 'v.status = ?' : "v.status IN ('submitted', 'changes_requested')";
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ADMIN_SELECT} WHERE ${where} AND s.status NOT IN ('closed') ORDER BY v.submitted_at IS NULL, v.submitted_at, s.id LIMIT 200`,
    status ? [status] : [],
  );
  return Promise.all(rows.map(toAdmin));
}

export async function adminGet(spaceId: number): Promise<AdminPropertyVerification> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE s.id = ?`, [spaceId]);
  if (!rows[0]) throw new HttpError(404, 'Space not found', 'space_not_found');
  return toAdmin(rows[0]);
}

export async function submittedCount(): Promise<number> {
  const [[r]] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM space_verifications WHERE status = 'submitted'");
  return Number(r.n);
}

/** Opening a document: only properties.verify admins (checked by the route), and every view is audited. */
export async function openFile(adminId: number, fileId: number): Promise<StoredFileInfo> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT space_id, kind, storage_key, mime_type, size_bytes FROM space_verification_files WHERE id = ?', [fileId]);
  const f = rows[0];
  if (!f) throw new HttpError(404, 'File not found', 'file_not_found');
  await audit(pool, adminId, 'property_doc_view', 'space', Number(f.space_id), { file: fileId, kind: f.kind });
  return { key: f.storage_key, mimeType: f.mime_type, sizeBytes: Number(f.size_bytes) };
}

/** Checklist ticks and the site visit (date, who, notes, photos). */
export async function saveReview(
  adminId: number,
  spaceId: number,
  body: { checklist: PropertyChecklistItem[]; visitDate?: string; visitBy?: string; visitNotes?: string },
  visitPhotos: string[],
): Promise<AdminPropertyVerification> {
  const stored: Awaited<ReturnType<typeof storeOne>>[] = [];
  try {
    for (const p of visitPhotos) {
      if (!isImage(await detectType(p))) throw new HttpError(400, 'Site visit photos must be JPG, PNG or WebP.', 'bad_file_type');
      stored.push(await storeOne(spaceId, 'visit_photo', p));
    }
    await withTransaction(async (conn) => {
      const [[s]] = await conn.query<RowDataPacket[]>('SELECT id FROM spaces WHERE id = ? FOR UPDATE', [spaceId]);
      if (!s) throw new HttpError(404, 'Space not found', 'space_not_found');
      await conn.execute('INSERT IGNORE INTO space_verifications (space_id) VALUES (?)', [spaceId]);
      await conn.execute('UPDATE space_verifications SET checklist = ?, visit_date = ?, visit_by = ?, visit_notes = ? WHERE space_id = ?', [
        JSON.stringify(body.checklist), body.visitDate ?? null, body.visitBy ?? null, body.visitNotes ?? null, spaceId,
      ]);
      if (stored.length) {
        await conn.query('INSERT INTO space_verification_files (space_id, kind, storage_key, mime_type, size_bytes, uploaded_by) VALUES ?', [
          stored.map((f) => [spaceId, 'visit_photo', f.key, f.mime, f.size, adminId]),
        ]);
      }
      await audit(conn, adminId, body.visitDate ? 'property_visit' : 'property_checklist', 'space', spaceId, { checklist: body.checklist, visitDate: body.visitDate ?? null, photos: stored.length });
    });
  } catch (err) {
    await Promise.all(stored.map((f) => storage.remove(f.key).catch(() => {})));
    throw err;
  }
  return adminGet(spaceId);
}

/** Verify (every checklist item ticked and a site visit recorded) or send back with reasons. */
/**
 * BG team decision (permission properties.verify; read-only on the space itself).
 * - Space with the BG team ('pending_review'): verify = documents verified (checklist + site visit) AND every detail
 *   checked, so it goes to final approval ('bg_approved', admins told); send back = the space returns to the owner as a
 *   draft (documents open for changes) with the reasons.
 * - Any other space (e.g. a live space sending its documents before the 14-day deadline): documents only.
 */
export async function decide(
  adminId: number,
  spaceId: number,
  body: { decision: 'verify' | 'send_back'; reasons?: PropertyReason[]; spaceReasons?: SendBackReason[]; note?: string },
): Promise<AdminPropertyVerification> {
  await withTransaction(async (conn) => {
    const [[s]] = await conn.query<RowDataPacket[]>(`SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE s.id = ? FOR UPDATE`, [spaceId]);
    if (!s) throw new HttpError(404, 'Space not found', 'space_not_found');
    assertNotClosed(s);
    const withBg = s.status === 'pending_review';
    const r = await row(conn, spaceId);
    // With the BG team the documents may already be verified (e.g. re-sent after a photo fix).
    const docsOk = r?.status === 'submitted' || (withBg && r?.status === 'verified');
    if (!docsOk) throw new HttpError(409, 'The owner has not sent the documents yet (or they were already decided).', 'not_submitted');

    if (body.decision === 'verify') {
      if (r!.status === 'submitted') {
        const ticked = new Set(json<string[]>(r!.checklist, []));
        // The walkthrough video is optional: its checklist item only counts when a video was uploaded.
        const [[vid]] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM space_verification_files WHERE space_id = ? AND kind = 'walkthrough' AND replaced = 0", [spaceId]);
        const required = PROPERTY_CHECKLIST.filter((c) => c !== 'video_matches_photos' || Number(vid?.n) > 0);
        const unticked = required.filter((c) => !ticked.has(c));
        if (unticked.length || !r!.visit_date) throw new HttpError(400, 'Tick every checklist item and record the site visit first.', 'checklist_incomplete');
      }
      if (withBg) await assertComplete(conn, s, false);
      if (r!.status === 'submitted') {
        await conn.execute(
          "UPDATE space_verifications SET status = 'verified', verified_by = ?, verified_at = UTC_TIMESTAMP(), deadline_at = NULL, reasons = NULL, review_note = NULL WHERE space_id = ?",
          [adminId, spaceId],
        );
        await audit(conn, adminId, 'property_verify', 'space', spaceId);
        await notify(conn, Number(s.owner_id), {
          kind: 'property_verified',
          title: 'Owner & property verified',
          body: `"${s.name}" is verified. Customers see the ✔ Verified space badge once it is live.`,
          link: `/owner/studios/${spaceId}#verification`,
        });
      }
      if (withBg) {
        await conn.execute("UPDATE spaces SET status = 'bg_approved', bg_verified_by = ?, bg_verified_at = UTC_TIMESTAMP(), review_note = NULL WHERE id = ?", [adminId, spaceId]);
        await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'bg_approved', text: body.note ?? null });
        await audit(conn, adminId, 'space_bg_approve', 'space', spaceId, body.note ? { note: body.note } : undefined);
        await notifySpace(conn, spaceId, 'bg_approved', body.note);
      } else {
        await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'note', text: 'Owner and property verified (documents and site visit).' });
      }
    } else {
      const reasons = body.reasons ?? [];
      const spaceReasons = withBg ? body.spaceReasons ?? [] : [];
      if (!reasons.length && !spaceReasons.length && !(body.note && body.note.length >= 3)) {
        throw new HttpError(400, 'Tick a reason or write what to change.', 'reason_required');
      }
      await conn.execute("UPDATE space_verifications SET status = 'changes_requested', reasons = ?, review_note = ? WHERE space_id = ?", [
        JSON.stringify(reasons), body.note ?? null, spaceId,
      ]);
      const text = [...spaceReasons.map((x) => SEND_BACK_REASON_LABELS[x]), ...reasons.map((x) => PROPERTY_REASON_LABELS[x]), ...(body.note ? [body.note] : [])].join('. ');
      await audit(conn, adminId, 'property_send_back', 'space', spaceId, { reasons, spaceReasons, note: body.note ?? null });
      if (withBg) {
        // Back to the owner as a draft: they fix the details and documents, then send it for review again.
        await conn.execute('UPDATE spaces SET status = ?, review_note = ?, bg_verified_by = NULL, bg_verified_at = NULL WHERE id = ?', ['draft', text, spaceId]);
        await addReviewEntry(conn, {
          spaceId, authorId: adminId, role: 'admin', kind: 'sent_back', reasons: spaceReasons,
          text: [...reasons.map((x) => PROPERTY_REASON_LABELS[x]), ...(body.note ? [body.note] : [])].join('. ') || null,
        });
        await notifySpace(conn, spaceId, 'reject', text);
      } else {
        await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: 'note', text: `Verification: please update your documents. ${text}` });
        await notify(conn, Number(s.owner_id), {
          kind: 'property_changes',
          title: 'Please update your verification documents',
          body: `"${s.name}": ${text}`,
          link: `/owner/studios/${spaceId}#verification`,
        });
      }
    }
  });
  return adminGet(spaceId);
}

// ---------------------------------------------------------------- jobs

/** Daily: live spaces that missed their 14-day verification deadline are paused (owner told). */
export async function suspendOverdue(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>(
    `SELECT v.space_id FROM space_verifications v JOIN spaces s ON s.id = v.space_id
      WHERE v.status <> 'verified' AND v.deadline_at IS NOT NULL AND v.deadline_at <= UTC_TIMESTAMP() AND s.status = 'verified' LIMIT 200`,
  );
  let n = 0;
  for (const d of due) {
    const done = await withTransaction(async (conn) => {
      const [[s]] = await conn.query<RowDataPacket[]>('SELECT id, status, owner_id, name FROM spaces WHERE id = ? FOR UPDATE', [d.space_id]);
      if (!s || s.status !== 'verified' || (await isVerified(conn, Number(s.id)))) return false;
      const note = `Owner & property verification was not completed within ${PROPERTY_GRACE_DAYS} days.`;
      await conn.execute("UPDATE spaces SET status = 'suspended', review_note = ? WHERE id = ?", [note, s.id]);
      await addReviewEntry(conn, { spaceId: Number(s.id), authorId: null, role: 'system', kind: 'suspended', text: note });
      await audit(conn, null, 'property_deadline_suspend', 'space', Number(s.id));
      await notify(conn, Number(s.owner_id), {
        kind: 'space_suspended',
        title: 'Your space is paused',
        body: `"${s.name}" is hidden from customers: ${note} Send your documents in the Verification section to get it back.`,
        link: `/owner/studios/${s.id}#verification`,
      });
      return true;
    });
    if (done) n += 1;
  }
  return n;
}

/** Daily: document files of spaces closed for 90+ days are deleted (the verification result stays). */
export async function deleteExpiredFiles(): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT f.id, f.storage_key, f.space_id FROM space_verification_files f JOIN spaces s ON s.id = f.space_id
      WHERE s.status = 'closed' AND COALESCE(s.close_approved_at, s.updated_at) < UTC_TIMESTAMP() - INTERVAL ? DAY LIMIT 500`,
    [PROPERTY_DOC_RETENTION_DAYS],
  );
  if (!rows.length) return 0;
  await Promise.all(rows.map((r) => storage.remove(String(r.storage_key)).catch(() => {})));
  await pool.query('DELETE FROM space_verification_files WHERE id IN (?)', [rows.map((r) => r.id)]);
  const spaces = [...new Set(rows.map((r) => Number(r.space_id)))];
  for (const id of spaces) {
    await pool.execute('UPDATE space_verifications SET files_deleted_at = UTC_TIMESTAMP() WHERE space_id = ?', [id]);
    await audit(pool, null, 'property_files_deleted', 'space', id);
  }
  return rows.length;
}

/** Account deletion: every verification file of the person's spaces (the result stays). */
export async function purgeOwnerFiles(conn: PoolConnection, userId: number): Promise<string[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT f.id, f.storage_key FROM space_verification_files f JOIN spaces s ON s.id = f.space_id WHERE s.owner_id = ?',
    [userId],
  );
  if (rows.length) await conn.query('DELETE FROM space_verification_files WHERE id IN (?)', [rows.map((r) => r.id)]);
  await conn.execute('UPDATE space_verifications v JOIN spaces s ON s.id = v.space_id SET v.id_last4 = NULL, v.files_deleted_at = UTC_TIMESTAMP() WHERE s.owner_id = ?', [userId]);
  return rows.map((r) => String(r.storage_key));
}
