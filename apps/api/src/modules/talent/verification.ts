// Phase 3b: identity (ID + live selfie), audition video and social-media ownership.
// Rules: docs/product/elite-talent-business-rules.md sections 4, 5 and 18.
// - Only the ID type and last 4 characters are stored as data; never a full ID/Aadhaar number.
// - Uploaded files are private: admins fetch them through readMediaForAdmin (permission-checked and audited).
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  MAX_AUDITION_SECONDS,
  type AdminPermission,
  type AdminTalentVerification,
  type MediaKind,
  type TalentMediaItem,
  type TalentVerification,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { cleanImage, detectType, EXTENSION, isImage, isVideo, videoDurationSeconds, type DetectedType } from '../../utils/uploads';
import type { Decision, KycDecision, KycFields, SocialBody } from './verificationSchema';
import { portfolioOf } from './portfolio';
import type { StoredFileInfo } from '../../utils/sendStoredFile';

export const VERIFICATION_COLUMNS = `t.id_type, t.id_last4, t.kyc_status, t.kyc_note, t.audition_status, t.audition_note,
  t.social_code, t.social_platform, t.social_handle, t.social_status, t.social_note`;

/** Which admin permission is needed to open each kind of private file. */
const VIEW_PERMISSION: Record<MediaKind, AdminPermission> = {
  id_front: 'talent.kyc',
  id_back: 'talent.kyc',
  selfie: 'talent.kyc',
  audition: 'talent.manage',
  photo: 'talent.manage',
  video: 'talent.manage',
};

export function toVerification(r: RowDataPacket): TalentVerification {
  return {
    kyc: { status: r.kyc_status, idType: r.id_type ?? null, idLast4: r.id_last4 ?? null, note: r.kyc_note ?? null },
    audition: { status: r.audition_status, note: r.audition_note ?? null },
    social: {
      status: r.social_status,
      code: r.social_code ?? null,
      platform: r.social_platform ?? null,
      handle: r.social_handle ?? null,
      note: r.social_note ?? null,
    },
  };
}

export async function verificationFor(talentId: number): Promise<TalentVerification> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${VERIFICATION_COLUMNS} FROM talent_profiles t WHERE t.id = ?`, [talentId]);
  if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  return toVerification(rows[0]);
}

function toMedia(r: RowDataPacket): TalentMediaItem {
  return {
    id: Number(r.id),
    kind: r.kind,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
    status: r.status,
    reviewNote: r.review_note ?? null,
    showcaseHidden: false,
    createdAt: (r.created_at as Date).toISOString(),
  };
}

export async function adminVerification(talentId: number): Promise<AdminTalentVerification> {
  const v = await verificationFor(talentId);
  const portfolio = await portfolioOf(talentId);
  const [media] = await pool.query<RowDataPacket[]>(
    `SELECT id, kind, mime_type, size_bytes, duration_seconds, status, review_note, created_at
       FROM talent_media WHERE talent_id = ? AND kind IN ('id_front', 'id_back', 'selfie', 'audition') AND status <> 'replaced'
      ORDER BY FIELD(kind, 'id_front', 'id_back', 'selfie', 'audition'), id DESC`,
    [talentId],
  );
  return { ...v, media: media.map(toMedia), portfolio };
}

// ---------------------------------------------------------------- talent side

/** The signed-in user's talent profile row, locked. Blocked talent cannot upload anything. */
async function lockOwnTalent(conn: PoolConnection, userId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id, status, kyc_status, audition_status, social_status, social_code FROM talent_profiles WHERE user_id = ? FOR UPDATE',
    [userId],
  );
  if (!rows[0]) throw new HttpError(404, 'Create your talent profile first', 'no_talent_profile');
  if (rows[0].status === 'blocked') throw new HttpError(409, 'This profile is blocked.', 'talent_blocked');
  return rows[0];
}

interface StoredFile {
  kind: MediaKind;
  key: string;
  mime: string;
  size: number;
  duration: number | null;
}

/** Checks one uploaded file and copies it into storage. Returns what to record in talent_media. */
async function storeFile(talentId: number, kind: MediaKind, filePath: string, allow: (t: DetectedType | null) => boolean, label: string): Promise<StoredFile> {
  const type = await detectType(filePath);
  if (!type || !allow(type)) throw new HttpError(400, `${label}: this file type is not accepted.`, 'bad_file_type');

  let source = filePath;
  let mime: DetectedType = type;
  let duration: number | null = null;
  if (isImage(type)) {
    source = await cleanImage(filePath); // removes EXIF/GPS, re-encodes as JPEG
    mime = 'image/jpeg';
  } else if (isVideo(type)) {
    duration = await videoDurationSeconds(filePath);
    if (duration === null) throw new HttpError(400, `${label}: this video could not be read.`, 'bad_video');
  }
  try {
    const { size } = await fsp.stat(source);
    const key = `talent/${talentId}/${kind}/${crypto.randomUUID()}.${EXTENSION[mime]}`;
    await storage.putFile(key, source, mime);
    return { kind, key, mime, size, duration };
  } finally {
    if (source !== filePath) await fsp.rm(source, { force: true });
  }
}

async function recordFiles(conn: PoolConnection, talentId: number, userId: number, files: StoredFile[]) {
  const kinds = [...new Set(files.map((f) => f.kind))];
  // Earlier files of the same kinds are kept (as you chose) but marked as replaced.
  await conn.query("UPDATE talent_media SET status = 'replaced' WHERE talent_id = ? AND kind IN (?) AND status <> 'replaced'", [talentId, kinds]);
  await conn.query('INSERT INTO talent_media (talent_id, kind, storage_key, mime_type, size_bytes, duration_seconds, status, uploaded_by) VALUES ?', [
    files.map((f) => [talentId, f.kind, f.key, f.mime, f.size, f.duration, 'pending', userId]),
  ]);
}

async function talentIdForUser(userId: number): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id, status FROM talent_profiles WHERE user_id = ?', [userId]);
  if (!rows[0]) throw new HttpError(404, 'Create your talent profile first', 'no_talent_profile');
  if (rows[0].status === 'blocked') throw new HttpError(409, 'This profile is blocked.', 'talent_blocked');
  return Number(rows[0].id);
}

/** ID front (and back), plus a live selfie. Sets the ID check to pending. */
export async function submitKyc(
  userId: number,
  fields: KycFields,
  files: { idFront?: string; idBack?: string; selfie?: string },
): Promise<TalentVerification> {
  if (!files.idFront || !files.selfie) throw new HttpError(400, 'Upload a photo of your ID and a selfie.', 'files_missing');
  const talentId = await talentIdForUser(userId);
  const [row] = (await pool.query<RowDataPacket[]>('SELECT kyc_status FROM talent_profiles WHERE id = ?', [talentId]))[0];
  if (row.kyc_status === 'approved') throw new HttpError(409, 'Your ID is already verified.', 'kyc_already_approved');

  const idDoc = (t: DetectedType | null) => isImage(t) || t === 'application/pdf';
  const stored: StoredFile[] = [];
  try {
    stored.push(await storeFile(talentId, 'id_front', files.idFront, idDoc, 'ID (front)'));
    if (files.idBack) stored.push(await storeFile(talentId, 'id_back', files.idBack, idDoc, 'ID (back)'));
    stored.push(await storeFile(talentId, 'selfie', files.selfie, isImage, 'Selfie'));

    await withTransaction(async (conn) => {
      const t = await lockOwnTalent(conn, userId);
      if (t.kyc_status === 'approved') throw new HttpError(409, 'Your ID is already verified.', 'kyc_already_approved');
      await recordFiles(conn, talentId, userId, stored);
      await conn.execute("UPDATE talent_profiles SET id_type = ?, id_last4 = ?, kyc_status = 'pending', kyc_note = NULL WHERE id = ?", [
        fields.idType,
        fields.idLast4,
        talentId,
      ]);
      await audit(conn, userId, 'talent_kyc_submit', 'talent', talentId, { idType: fields.idType, files: stored.length });
    });
  } catch (err) {
    await Promise.all(stored.map((f) => storage.remove(f.key).catch(() => {})));
    throw err;
  }
  return verificationFor(talentId);
}

/** A 60-second performance video, private to admins. */
export async function submitAudition(userId: number, filePath?: string): Promise<TalentVerification> {
  if (!filePath) throw new HttpError(400, 'Choose your audition video.', 'files_missing');
  const talentId = await talentIdForUser(userId);
  const stored = await storeFile(talentId, 'audition', filePath, isVideo, 'Audition');
  try {
    if (stored.duration !== null && stored.duration > MAX_AUDITION_SECONDS) {
      throw new HttpError(400, `Your audition is ${stored.duration} seconds long. Please keep it to about 60 seconds (max ${MAX_AUDITION_SECONDS}).`, 'audition_too_long');
    }
    await withTransaction(async (conn) => {
      const t = await lockOwnTalent(conn, userId);
      if (t.audition_status === 'approved') throw new HttpError(409, 'Your audition is already approved.', 'audition_already_approved');
      await recordFiles(conn, talentId, userId, [stored]);
      await conn.execute("UPDATE talent_profiles SET audition_status = 'pending', audition_note = NULL WHERE id = ?", [talentId]);
      await audit(conn, userId, 'talent_audition_submit', 'talent', talentId, { seconds: stored.duration });
    });
  } catch (err) {
    await storage.remove(stored.key).catch(() => {});
    throw err;
  }
  return verificationFor(talentId);
}

/** Unambiguous letters and digits (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newSocialCode = () => `ELITE-${Array.from(crypto.randomBytes(5), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`;

/** Gives the talent their personal code to put in their Instagram/YouTube bio (created once). */
export async function socialCode(userId: number): Promise<TalentVerification> {
  const talentId = await withTransaction(async (conn) => {
    const t = await lockOwnTalent(conn, userId);
    if (!t.social_code) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await conn.execute('UPDATE talent_profiles SET social_code = ? WHERE id = ?', [newSocialCode(), t.id]);
          break;
        } catch (err) {
          if ((err as { code?: string }).code !== 'ER_DUP_ENTRY' || attempt === 4) throw err;
        }
      }
    }
    return Number(t.id);
  });
  return verificationFor(talentId);
}

/** The talent says "the code is in my bio now" and tells us which account (kept private). */
export async function submitSocial(userId: number, body: SocialBody): Promise<TalentVerification> {
  const talentId = await withTransaction(async (conn) => {
    const t = await lockOwnTalent(conn, userId);
    if (!t.social_code) throw new HttpError(400, 'Get your code first.', 'no_social_code');
    if (t.social_status === 'verified') throw new HttpError(409, 'Your social media account is already confirmed.', 'social_already_verified');
    await conn.execute("UPDATE talent_profiles SET social_platform = ?, social_handle = ?, social_status = 'pending', social_note = NULL WHERE id = ?", [
      body.platform,
      body.handle,
      t.id,
    ]);
    await audit(conn, userId, 'talent_social_submit', 'talent', Number(t.id), { platform: body.platform });
    return Number(t.id);
  });
  return verificationFor(talentId);
}

// ---------------------------------------------------------------- admin side

async function lockTalent(conn: PoolConnection, talentId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT t.id, t.status, ${VERIFICATION_COLUMNS} FROM talent_profiles t WHERE t.id = ? FOR UPDATE`, [talentId]);
  if (!rows[0]) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  return rows[0];
}

async function markMedia(conn: PoolConnection, talentId: number, kinds: MediaKind[], decision: 'approve' | 'reject', adminId: number, reason: string) {
  await conn.query(
    `UPDATE talent_media SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
      WHERE talent_id = ? AND kind IN (?) AND status = 'pending'`,
    [decision === 'approve' ? 'approved' : 'rejected', reason, adminId, talentId, kinds],
  );
}

/** Approve or reject the ID check. Approving without uploads (checked offline) needs the ID type and last 4. */
export async function decideKyc(adminId: number, talentId: number, body: KycDecision): Promise<AdminTalentVerification> {
  await withTransaction(async (conn) => {
    const t = await lockTalent(conn, talentId);
    const offline = t.kyc_status === 'not_submitted' || t.kyc_status === 'rejected';
    if (body.decision === 'reject' && t.kyc_status !== 'pending') throw new HttpError(409, 'There is no ID waiting for review.', 'nothing_to_review');
    if (body.decision === 'approve' && t.kyc_status === 'approved') throw new HttpError(409, 'The ID is already approved.', 'already_decided');
    const idType = body.idType ?? t.id_type;
    const idLast4 = body.idLast4 ?? t.id_last4;
    if (body.decision === 'approve' && (!idType || !idLast4)) {
      throw new HttpError(400, 'Enter the ID type and its last 4 characters.', 'id_details_required');
    }
    await conn.execute('UPDATE talent_profiles SET kyc_status = ?, kyc_note = ?, id_type = ?, id_last4 = ? WHERE id = ?', [
      body.decision === 'approve' ? 'approved' : 'rejected',
      body.reason,
      idType ?? null,
      idLast4 ?? null,
      talentId,
    ]);
    await markMedia(conn, talentId, ['id_front', 'id_back', 'selfie'], body.decision, adminId, body.reason);
    await audit(conn, adminId, `talent_kyc_${body.decision}`, 'talent', talentId, { reason: body.reason, offline: offline && body.decision === 'approve' });
  });
  return adminVerification(talentId);
}

export async function decideAudition(adminId: number, talentId: number, body: Decision): Promise<AdminTalentVerification> {
  await withTransaction(async (conn) => {
    const t = await lockTalent(conn, talentId);
    if (t.audition_status !== 'pending') throw new HttpError(409, 'There is no audition waiting for review.', 'nothing_to_review');
    await conn.execute('UPDATE talent_profiles SET audition_status = ?, audition_note = ? WHERE id = ?', [
      body.decision === 'approve' ? 'approved' : 'rejected',
      body.reason,
      talentId,
    ]);
    await markMedia(conn, talentId, ['audition'], body.decision, adminId, body.reason);
    await audit(conn, adminId, `talent_audition_${body.decision}`, 'talent', talentId, { reason: body.reason });
  });
  return adminVerification(talentId);
}

export async function decideSocial(adminId: number, talentId: number, body: Decision): Promise<AdminTalentVerification> {
  await withTransaction(async (conn) => {
    const t = await lockTalent(conn, talentId);
    if (t.social_status !== 'pending') throw new HttpError(409, 'There is no social media check waiting for review.', 'nothing_to_review');
    await conn.execute('UPDATE talent_profiles SET social_status = ?, social_note = ? WHERE id = ?', [
      body.decision === 'approve' ? 'verified' : 'rejected',
      body.reason,
      talentId,
    ]);
    await audit(conn, adminId, `talent_social_${body.decision}`, 'talent', talentId, { reason: body.reason });
  });
  return adminVerification(talentId);
}

/**
 * Checks that an admin may open this file and records the view (once per viewing: video players send many
 * range requests, so only the first one, without a range or starting at byte 0, is logged).
 */
export async function mediaForAdmin(
  adminId: number,
  permissions: AdminPermission[],
  mediaId: number,
  rangeHeader: string | undefined,
): Promise<StoredFileInfo> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id, talent_id, kind, status, storage_key, mime_type, size_bytes FROM talent_media WHERE id = ?', [mediaId]);
  const m = rows[0];
  if (!m || m.status === 'processing' || m.status === 'failed') throw new HttpError(404, 'File not found', 'file_not_found');
  const needed = VIEW_PERMISSION[m.kind as MediaKind];
  if (!permissions.includes(needed)) throw new HttpError(403, 'You do not have permission to view this file', 'missing_permission');
  if (!rangeHeader || /^bytes=0-/.test(rangeHeader)) {
    await audit(pool, adminId, 'talent_media_view', 'talent_media', Number(m.id), { talentId: Number(m.talent_id), kind: m.kind });
  }
  return { key: m.storage_key, mimeType: m.mime_type, sizeBytes: Number(m.size_bytes) };
}

/** Badge prerequisites (rules section 5). Downgrades are always allowed. */
export async function assertBadgeAllowed(conn: PoolConnection, talentId: number, badge: string): Promise<void> {
  if (badge === 'basic') return;
  const [[t]] = await conn.query<RowDataPacket[]>('SELECT kyc_status, audition_status, social_status FROM talent_profiles WHERE id = ?', [talentId]);
  const missing: string[] = [];
  if (t.kyc_status !== 'approved') missing.push('ID approved');
  if (badge === 'pro' || badge === 'elite') {
    if (t.audition_status !== 'approved') missing.push('audition approved');
    if (t.social_status !== 'verified') missing.push('social media ownership confirmed');
    const [[p]] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM talent_media WHERE talent_id = ? AND kind IN ('photo', 'video') AND status = 'approved'",
      [talentId],
    );
    if (Number(p.n) === 0) missing.push('at least one approved portfolio photo or video');
  }
  if (missing.length) {
    throw new HttpError(409, `This badge needs: ${missing.join(', ')}.`, 'badge_requirements');
  }
}

