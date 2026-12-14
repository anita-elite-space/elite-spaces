// Business logic for users: profile and account deletion. Keep SQL here, not in routes.
// Deletion (CLAUDE.md rule 7, DPDP Act, Apple): requesting hides the account at once and signs it out
// everywhere; signing in again within ACCOUNT_DELETION_GRACE_DAYS cancels; after that purgeDueAccounts()
// removes personal data and uploaded files. Booking, payment and audit records stay (without name or phone)
// because the law requires them.
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { ACCOUNT_DELETION_GRACE_DAYS, CONDUCT_VERSION } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { storage } from '../../integrations/storage';
import { HttpError } from '../../middleware/error';
import type { Role } from '../../middleware/auth';
import { audit } from '../../utils/audit';
import { phoneFingerprint } from '../../utils/phoneHash';
import type { ProfileUpdateBody } from './schema';
import { purgeUserDisputes } from '../disputes/service';
import { purgeOwnerFiles } from '../propertyVerification/service';
import { purgeUserDamage } from '../damageClaims/service';

export interface Me {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  role: Role;
  language: 'en' | 'hi' | 'mr';
  ageConfirmedAt: string | null;
  /** Accepted the current Code of Conduct (required before enquiries, requests, applications and submissions). */
  conductAccepted: boolean;
  createdAt: Date;
}

/** Marker on studios hidden because their owner asked to delete the account (restored if they come back). */
const OWNER_LEAVING_NOTE = 'Owner requested account deletion';

export async function getMe(userId: number): Promise<Me> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, phone, name, email, role, language, age_confirmed_at, conduct_version, created_at
       FROM users
      WHERE id = ? AND is_active = 1 AND deleted_at IS NULL AND deletion_requested_at IS NULL AND suspended_at IS NULL`,
    [userId],
  );
  const u = rows[0];
  if (!u) throw new HttpError(401, 'Sign in required', 'unauthorized');
  return {
    id: Number(u.id),
    phone: u.phone,
    name: u.name,
    email: u.email,
    role: u.role,
    language: u.language,
    ageConfirmedAt: u.age_confirmed_at ? (u.age_confirmed_at as Date).toISOString() : null,
    conductAccepted: u.conduct_version === CONDUCT_VERSION,
    createdAt: u.created_at,
  };
}

export async function updateMe(userId: number, body: ProfileUpdateBody): Promise<Me> {
  const columns = { name: 'name', email: 'email', language: 'language' } as const;
  const keys = Object.keys(body) as (keyof typeof columns)[];
  await withTransaction(async (conn) => {
    const [res] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE id = ? AND deleted_at IS NULL AND deletion_requested_at IS NULL FOR UPDATE',
      [userId],
    );
    if (!res[0]) throw new HttpError(401, 'Sign in required', 'unauthorized');
    await conn.execute(`UPDATE users SET ${keys.map((k) => `${columns[k]} = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => body[k] ?? null),
      userId,
    ]);
    await audit(conn, userId, 'profile_update', 'user', userId, { fields: keys });
  });
  return getMe(userId);
}

// ---------------------------------------------------------------- Code of Conduct (rules section 21)

export async function acceptConduct(userId: number, version: string): Promise<Me> {
  if (version !== CONDUCT_VERSION) throw new HttpError(400, 'The Code of Conduct has changed. Please reload the page and read it again.', 'conduct_outdated');
  await withTransaction(async (conn) => {
    await conn.execute('UPDATE users SET conduct_version = ?, conduct_accepted_at = UTC_TIMESTAMP() WHERE id = ?', [version, userId]);
    await audit(conn, userId, 'conduct_accept', 'user', userId, { version });
  });
  return getMe(userId);
}

/** "All users must accept the Code of Conduct before their first booking" (and before enquiries, requests, applications). */
export async function assertConductAccepted(db: PoolConnection | typeof pool, userId: number): Promise<void> {
  const [rows] = await db.query<RowDataPacket[]>('SELECT conduct_version FROM users WHERE id = ?', [userId]);
  if (rows[0]?.conduct_version !== CONDUCT_VERSION) {
    throw new HttpError(403, 'Please read and accept the Code of Conduct first.', 'conduct_required');
  }
}

// ---------------------------------------------------------------- deletion request

export async function requestDeletion(userId: number): Promise<{ deleteAfter: string }> {
  const deleteAfter = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL AND deletion_requested_at IS NULL FOR UPDATE',
      [userId],
    );
    const user = rows[0];
    if (!user) throw new HttpError(401, 'Sign in required', 'unauthorized');
    if (user.role === 'admin') {
      throw new HttpError(409, 'Admin accounts cannot be deleted here. Ask another admin to remove your admin access first.', 'admin_cannot_delete');
    }
    // Records needed for an open safety investigation must stay (rules section 21).
    const [[inv]] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM incidents WHERE accused_user_id = ? AND status <> 'resolved'",
      [userId],
    );
    if (Number(inv.n) > 0) {
      throw new HttpError(409, 'Your account cannot be deleted while a safety review about it is open. Our team will contact you.', 'open_investigation');
    }

    // Open commitments must be settled first.
    const [[mine]] = await conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM bookings
        WHERE renter_id = ? AND status IN ('confirmed', 'awaiting_owner') AND ends_at > UTC_TIMESTAMP()`,
      [userId],
    );
    if (Number(mine.n) > 0) {
      throw new HttpError(409, `You have ${mine.n} upcoming booking(s). Cancel them first, then delete your account.`, 'upcoming_bookings');
    }
    const [[studio]] = await conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM bookings b JOIN spaces s ON s.id = b.space_id
        WHERE s.owner_id = ? AND b.status IN ('confirmed', 'awaiting_owner') AND b.ends_at > UTC_TIMESTAMP()`,
      [userId],
    );
    if (Number(studio.n) > 0) {
      throw new HttpError(409, `Your spaces have ${studio.n} upcoming booking(s). Contact our team to hand them over before deleting your account.`, 'studio_bookings');
    }

    // Release held slots, hide studios, sign out everywhere. The talent profile is hidden by the
    // public search rule (owner account has a deletion request).
    const [held] = await conn.query<RowDataPacket[]>("SELECT id FROM bookings WHERE renter_id = ? AND status = 'held' FOR UPDATE", [userId]);
    for (const b of held) {
      await conn.execute("UPDATE bookings SET status = 'cancelled', cancelled_by = 'system', cancel_reason = 'account_deletion' WHERE id = ?", [b.id]);
      await conn.execute('DELETE FROM booking_slots WHERE booking_id = ?', [b.id]);
    }
    await conn.execute("UPDATE spaces SET status = 'suspended', review_note = ? WHERE owner_id = ? AND status = 'verified'", [OWNER_LEAVING_NOTE, userId]);
    await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
    // Open Get Matched requests are cancelled so our team stops working on them.
    await conn.execute("UPDATE match_requests SET status = 'cancelled' WHERE user_id = ? AND status IN ('new', 'shortlisted', 'more_requested')", [userId]);
    await conn.execute('UPDATE users SET deletion_requested_at = UTC_TIMESTAMP() WHERE id = ?', [userId]);
    await audit(conn, userId, 'account_delete_requested', 'user', userId, { heldReleased: held.length });

    const [[when]] = await conn.query<RowDataPacket[]>('SELECT deletion_requested_at + INTERVAL ? DAY AS due FROM users WHERE id = ?', [
      ACCOUNT_DELETION_GRACE_DAYS,
      userId,
    ]);
    return (when.due as Date).toISOString();
  });
  return { deleteAfter };
}

/**
 * Called when someone signs in while their deletion is pending: cancels it and brings back what was hidden.
 * Returns true if a deletion was cancelled.
 */
export async function cancelDeletionOnSignIn(conn: PoolConnection, userId: number): Promise<boolean> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT deletion_requested_at FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
    [userId],
  );
  if (!rows[0]?.deletion_requested_at) return false;
  await conn.execute('UPDATE users SET deletion_requested_at = NULL WHERE id = ?', [userId]);
  await conn.execute("UPDATE spaces SET status = 'verified', review_note = NULL WHERE owner_id = ? AND status = 'suspended' AND review_note = ?", [
    userId,
    OWNER_LEAVING_NOTE,
  ]);
  await audit(conn, userId, 'account_delete_cancelled', 'user', userId);
  return true;
}

// ---------------------------------------------------------------- purge after the grace period

/** Removes the personal data of one account whose grace period has ended. Returns storage keys to delete. */
async function purgeOne(conn: PoolConnection, userId: number): Promise<string[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, phone FROM users
      WHERE id = ? AND deleted_at IS NULL AND deletion_requested_at <= UTC_TIMESTAMP() - INTERVAL ? DAY FOR UPDATE`,
    [userId, ACCOUNT_DELETION_GRACE_DAYS],
  );
  const user = rows[0];
  if (!user) return [];

  const keys: string[] = [];
  const [talent] = await conn.query<RowDataPacket[]>('SELECT id, status FROM talent_profiles WHERE user_id = ? FOR UPDATE', [userId]);
  for (const t of talent) {
    // "A blocked talent cannot reapply": keep only a keyed fingerprint of the phone.
    if (t.status === 'blocked') {
      await conn.execute('INSERT IGNORE INTO blocked_talent_phones (phone_hash) VALUES (?)', [phoneFingerprint(user.phone)]);
    }
    const [media] = await conn.query<RowDataPacket[]>('SELECT storage_key, source_key FROM talent_media WHERE talent_id = ?', [t.id]);
    for (const m of media) keys.push(...([m.storage_key, m.source_key].filter(Boolean) as string[]));
    await conn.execute('DELETE FROM talent_media WHERE talent_id = ?', [t.id]);
    await conn.execute('DELETE FROM talent_videos WHERE talent_id = ?', [t.id]);
    await conn.execute('DELETE FROM talent_emergency_contacts WHERE talent_id = ?', [t.id]);
    await conn.execute("UPDATE gig_applications SET message = NULL, status = IF(status = 'applied', 'withdrawn', status) WHERE talent_id = ?", [t.id]);
    await conn.execute(
      `UPDATE talent_profiles SET
         status = 'closed', status_reason = 'Account deleted', status_changed_at = UTC_TIMESTAMP(), badge = 'basic',
         slug = CONCAT('closed-', id), name = 'Deleted account', stage_name = NULL, first_name = 'Deleted',
         headline = 'Deleted account', bio = NULL, styles = NULL, languages = NULL, past_events = NULL, travel_cities = NULL,
         starting_price_paise = NULL, price_max_paise = NULL, photo_url = NULL, resume_url = NULL,
         contact_phone = NULL, contact_email = NULL, consent_at = NULL,
         id_type = NULL, id_last4 = NULL, kyc_note = NULL, audition_note = NULL,
         social_code = NULL, social_platform = NULL, social_handle = NULL, social_note = NULL,
         police_verified_until = NULL, police_note = NULL
       WHERE id = ?`,
      [t.id],
    );
  }

  // Free text the person wrote as a customer.
  await conn.execute('UPDATE talent_enquiries SET message = NULL, venue = NULL WHERE user_id = ?', [userId]);
  await conn.execute(
    'UPDATE match_requests SET venue = NULL, style = NULL, mood = NULL, notes = NULL, customer_comment = NULL WHERE user_id = ?',
    [userId],
  );
  // Review comments are personal text: removed (the star rating stays, shown as "Former customer").
  await conn.execute('UPDATE reviews SET comment = NULL WHERE renter_id = ?', [userId]);
  // Customer care chats (messages are removed with them, ON DELETE CASCADE).
  await conn.execute('DELETE FROM support_conversations WHERE user_id = ?', [userId]);
  await conn.execute('DELETE FROM showcase_likes WHERE user_id = ?', [userId]);
  await conn.execute('DELETE FROM showcase_saves WHERE user_id = ?', [userId]);
  await conn.execute('DELETE FROM refresh_tokens WHERE user_id = ?', [userId]);
  await conn.execute('DELETE FROM device_tokens WHERE user_id = ?', [userId]);
  await conn.execute('DELETE FROM notifications WHERE user_id = ?', [userId]);
  await conn.execute('UPDATE space_review_notes SET body = NULL, author_id = NULL WHERE author_id = ?', [userId]);
  await conn.execute('DELETE FROM otp_codes WHERE phone = ?', [user.phone]);
  // The row stays for booking/payment/audit records, with no way to identify the person. The phone column is
  // unique and required, so it becomes a placeholder; the same number can sign up again as a new account.
  await conn.execute(
    `UPDATE users SET phone = CONCAT('x', id), name = NULL, email = NULL, is_active = 0, age_confirmed_at = NULL,
            deleted_at = UTC_TIMESTAMP() WHERE id = ?`,
    [userId],
  );
  keys.push(...(await purgeUserDisputes(conn, userId)));
  keys.push(...(await purgeOwnerFiles(conn, userId)));
  keys.push(...(await purgeUserDamage(conn, userId)));
  await audit(conn, null, 'account_deleted', 'user', userId, { talentProfiles: talent.length, files: keys.length });
  return keys;
}

/** Hourly job: purge every account whose grace period has ended. Returns how many were purged. */
export async function purgeDueAccounts(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>(
    `SELECT u.id FROM users u WHERE u.deleted_at IS NULL AND u.deletion_requested_at <= UTC_TIMESTAMP() - INTERVAL ? DAY
        AND NOT EXISTS (SELECT 1 FROM incidents i WHERE i.accused_user_id = u.id AND i.status <> 'resolved')`,
    [ACCOUNT_DELETION_GRACE_DAYS],
  );
  let purged = 0;
  for (const row of due) {
    const keys = await withTransaction((conn) => purgeOne(conn, Number(row.id)));
    // Files are removed after the database change is committed; a failure here only leaves an orphan file.
    for (const key of keys) await storage.remove(key).catch((err) => console.error('[purge] could not remove file', key, err));
    purged += 1;
  }
  return purged;
}

/** Throws if this phone belongs to a talent who was blocked before deleting their account. */
export async function assertPhoneNotBlockedForTalent(conn: PoolConnection, phone: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT 1 FROM blocked_talent_phones WHERE phone_hash = ?', [phoneFingerprint(phone)]);
  if (rows[0]) throw new HttpError(409, 'This mobile number cannot register as talent. Contact our team if you think this is a mistake.', 'talent_phone_blocked');
}
