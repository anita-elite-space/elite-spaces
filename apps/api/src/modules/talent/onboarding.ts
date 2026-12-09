// Talent self-onboarding (Phase 2, rules section 4): a signed-in user creates and edits their own talent
// profile, accepts the Talent Agreement and submits it for admin review. SQL and rules live here.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { TALENT_AGREEMENT_VERSION, TALENT_REAPPLY_DAYS, type MyTalentProfile, type TalentStatus } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findContactInfo } from '../../utils/contactFilter';
import type { MyTalentCreateBody, MyTalentUpdateBody } from './schema';
import { toVerification, VERIFICATION_COLUMNS } from './verification';
import { assertConductAccepted, assertPhoneNotBlockedForTalent } from '../users/service';
import { portfolioOf } from './portfolio';
import { COLUMNS, DETAIL_COLUMNS, toDb, toProfile, uniqueTalentSlug, type ColumnKey } from './service';

/** The talent may edit only while the profile is not being reviewed or live. */
const EDITABLE: readonly TalentStatus[] = ['draft', 'changes_requested', 'rejected'];
const SUBMITTABLE = EDITABLE;

const MY_COLUMNS = `${DETAIL_COLUMNS}, t.name, t.status, t.status_reason, t.status_changed_at, t.contact_email, t.resume_url,
  t.agreement_version, t.agreement_accepted_at, ${VERIFICATION_COLUMNS}`;

/** Free-text fields checked for contact details, with the label shown in error messages. */
const TEXT_FIELDS: Partial<Record<keyof MyTalentUpdateBody, string>> = {
  stageName: 'your stage name',
  headline: 'your headline',
  bio: 'About you',
  styles: 'your styles',
  languages: 'languages',
  pastEvents: 'past events',
};

function assertNoContactInfo(body: Partial<MyTalentUpdateBody>) {
  for (const [field, label] of Object.entries(TEXT_FIELDS)) {
    const found = findContactInfo(body[field as keyof MyTalentUpdateBody] as string | null | undefined);
    if (found) {
      throw new HttpError(400, `Please remove ${found} from ${label}. All contact happens through Elite Spaces.`, 'contact_details');
    }
  }
}

function reapplyFrom(status: string, changedAt: Date | null): Date | null {
  if (status !== 'rejected' || !changedAt) return null;
  return new Date(changedAt.getTime() + TALENT_REAPPLY_DAYS * 86_400_000);
}

function toMine(r: RowDataPacket): MyTalentProfile {
  const from = reapplyFrom(r.status, r.status_changed_at);
  const waiting = from !== null && from.getTime() > Date.now();
  return {
    ...toProfile(r),
    legalName: r.name,
    status: r.status,
    statusReason: r.status_reason ?? null,
    contactEmail: r.contact_email ?? null,
    resumeUrl: r.resume_url ?? null,
    agreementVersion: r.agreement_version ?? null,
    agreementAcceptedAt: r.agreement_accepted_at ? (r.agreement_accepted_at as Date).toISOString() : null,
    canEdit: EDITABLE.includes(r.status),
    canSubmit: SUBMITTABLE.includes(r.status) && !waiting,
    reapplyFrom: from ? from.toISOString() : null,
    verification: toVerification(r),
    myPortfolio: [],
  };
}

export async function getMine(userId: number): Promise<MyTalentProfile | null> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${MY_COLUMNS} FROM talent_profiles t WHERE t.user_id = ?`, [userId]);
  if (!rows[0]) return null;
  return { ...toMine(rows[0]), myPortfolio: await portfolioOf(Number(rows[0].id)) };
}

async function lockMine(conn: PoolConnection, userId: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id, status, status_changed_at, starting_price_paise, price_max_paise, event_types, headline, bio, languages, styles FROM talent_profiles WHERE user_id = ? FOR UPDATE',
    [userId],
  );
  if (!rows[0]) throw new HttpError(404, 'You have not started a talent profile yet', 'no_talent_profile');
  return rows[0];
}

export async function createMine(userId: number, body: MyTalentCreateBody): Promise<MyTalentProfile> {
  assertNoContactInfo(body);
  await withTransaction(async (conn) => {
    const [users] = await conn.query<RowDataPacket[]>('SELECT phone, role FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [userId]);
    const user = users[0];
    if (!user) throw new HttpError(401, 'Please sign in again', 'unauthorized');
    if (user.role === 'admin') throw new HttpError(409, 'Admin accounts cannot have a talent profile. Use a different number.', 'admin_cannot_be_talent');
    await assertPhoneNotBlockedForTalent(conn, user.phone);
    const [existing] = await conn.query<RowDataPacket[]>('SELECT 1 FROM talent_profiles WHERE user_id = ?', [userId]);
    if (existing[0]) throw new HttpError(409, 'You already have a talent profile', 'talent_profile_exists');

    const slug = await uniqueTalentSlug(conn, body.stageName ?? body.firstName);

    const keys = (Object.keys(body) as ColumnKey[]).filter((k) => k in COLUMNS);
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO talent_profiles (user_id, slug, status, status_changed_at, contact_phone, ${keys.map((k) => COLUMNS[k]).join(', ')})
       VALUES (?, ?, 'draft', UTC_TIMESTAMP(), ?, ${keys.map(() => '?').join(', ')})`,
      [userId, slug, user.phone, ...keys.map((k) => toDb(k, body[k as keyof MyTalentCreateBody]))],
    );
    await audit(conn, userId, 'talent_self_create', 'talent', res.insertId, { slug });
  });
  return (await getMine(userId))!;
}

export async function updateMine(userId: number, body: MyTalentUpdateBody): Promise<MyTalentProfile> {
  assertNoContactInfo(body);
  await withTransaction(async (conn) => {
    const row = await lockMine(conn, userId);
    if (!EDITABLE.includes(row.status)) {
      throw new HttpError(409, 'Your profile is being reviewed or is live, so it cannot be edited now. Contact our team to change it.', 'profile_locked');
    }
    const min = body.startingPricePaise !== undefined ? body.startingPricePaise : row.starting_price_paise;
    const max = body.priceMaxPaise !== undefined ? body.priceMaxPaise : row.price_max_paise;
    if (min != null && max != null && Number(max) < Number(min)) {
      throw new HttpError(400, 'The highest price must not be below the starting price', 'bad_price_range');
    }
    const keys = (Object.keys(body) as ColumnKey[]).filter((k) => k in COLUMNS);
    await conn.execute(`UPDATE talent_profiles SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => toDb(k, body[k as keyof MyTalentUpdateBody])),
      row.id,
    ]);
    await audit(conn, userId, 'talent_self_update', 'talent', Number(row.id), { fields: keys });
  });
  return (await getMine(userId))!;
}

/** Accept the Talent Agreement (which records consent to be listed) and send the profile for review. */
export async function submitMine(userId: number): Promise<MyTalentProfile> {
  await withTransaction(async (conn) => {
    await assertConductAccepted(conn, userId);
    const row = await lockMine(conn, userId);
    if (!SUBMITTABLE.includes(row.status)) {
      throw new HttpError(409, row.status === 'blocked' ? 'This profile is blocked and cannot be submitted again.' : 'Your profile is already submitted or live.', 'cannot_submit');
    }
    const from = reapplyFrom(row.status, row.status_changed_at);
    if (from && from.getTime() > Date.now()) {
      throw new HttpError(409, `You can reapply from ${from.toISOString().slice(0, 10)} (${TALENT_REAPPLY_DAYS} days after rejection).`, 'reapply_too_soon');
    }
    const missing = [
      !row.headline && 'a headline',
      !row.bio && 'About you',
      !row.styles && 'your styles',
      !row.languages && 'languages',
      !row.event_types && 'at least one event type',
    ].filter(Boolean);
    if (missing.length) throw new HttpError(400, `Please add ${missing.join(', ')} before submitting.`, 'profile_incomplete');

    await conn.execute(
      `UPDATE talent_profiles
          SET status = 'submitted', status_reason = NULL, status_changed_at = UTC_TIMESTAMP(),
              consent_at = UTC_TIMESTAMP(), agreement_version = ?, agreement_accepted_at = UTC_TIMESTAMP()
        WHERE id = ?`,
      [TALENT_AGREEMENT_VERSION, row.id],
    );
    await audit(conn, userId, 'talent_self_submit', 'talent', Number(row.id), { from: row.status, agreement: TALENT_AGREEMENT_VERSION });
  });
  return (await getMine(userId))!;
}
