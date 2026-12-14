// Business logic for auth. Keep SQL here, not in routes.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../../config/db';
import { env } from '../../config/env';
import { sendOtpSms } from '../../integrations/sms';
import { HttpError } from '../../middleware/error';
import { cancelDeletionOnSignIn } from '../users/service';
import type { Role } from '../../middleware/auth';

export const OTP_TTL_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_REQUESTS_PER_WINDOW = 3;
export const OTP_REQUEST_WINDOW_MINUTES = 10;

export interface AuthResult {
  accessToken: string;
  accessTokenExpiresIn: number; // seconds
  refreshToken: string;
  user: { id: number; role: Role; isNew: boolean; deletionCancelled: boolean };
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
/** OTP hash is bound to the phone so a hash from one number is useless for another. */
const otpHash = (phone: string, code: string) => sha256(`${phone}:${code}`);

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

const isTestPhone = (phone: string) =>
  Boolean(env.OTP_TEST_PHONE && env.OTP_TEST_CODE && phone === env.OTP_TEST_PHONE);

// ---------------------------------------------------------------- OTP request

/**
 * Sends a sign-in code. In development only (no SMS provider yet), the code is also returned as devCode so the
 * sign-in screen can show it, e.g. when testing many accounts from a phone. Never returned in production or tests.
 */
export async function requestOtp(phone: string): Promise<{ devCode?: string }> {
  // Store reviewers sign in with the fixed OTP_TEST_CODE; no SMS is sent.
  if (isTestPhone(phone)) return {};

  const [[recent]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n,
            COALESCE(MAX(created_at) > UTC_TIMESTAMP() - INTERVAL ? SECOND, 0) AS in_cooldown
       FROM otp_codes
      WHERE phone = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE`,
    [OTP_RESEND_COOLDOWN_SECONDS, phone, OTP_REQUEST_WINDOW_MINUTES],
  );
  if (Number(recent.in_cooldown)) {
    throw new HttpError(429, `Please wait ${OTP_RESEND_COOLDOWN_SECONDS} seconds before asking for a new code`, 'otp_cooldown');
  }
  if (Number(recent.n) >= OTP_MAX_REQUESTS_PER_WINDOW) {
    throw new HttpError(429, 'Too many codes requested. Try again in a few minutes', 'otp_rate_limited');
  }

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const [saved] = await pool.execute<ResultSetHeader>(
    'INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? MINUTE)',
    [phone, otpHash(phone, code), OTP_TTL_MINUTES],
  );
  try {
    await sendOtpSms(phone, code, OTP_TTL_MINUTES);
  } catch (err) {
    // Not sent: remove it, so the person is not held back by the resend wait or the request limit.
    await pool.execute('DELETE FROM otp_codes WHERE id = ?', [saved.insertId]);
    throw err;
  }
  return env.NODE_ENV === 'development' ? { devCode: code } : {};
}

// ---------------------------------------------------------------- OTP verify

export async function verifyOtp(phone: string, code: string): Promise<AuthResult> {
  if (isTestPhone(phone)) {
    if (!safeEqual(code, env.OTP_TEST_CODE!)) throw new HttpError(400, 'Incorrect code', 'otp_invalid');
    return withTransaction((conn) => signIn(conn, phone));
  }

  // A wrong code must still save the attempt count, so failures are returned (committed), not thrown (rolled back).
  const outcome = await withTransaction(async (conn): Promise<AuthResult | HttpError> => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT id, code_hash, attempts, expires_at <= UTC_TIMESTAMP() AS expired
         FROM otp_codes
        WHERE phone = ? AND consumed_at IS NULL
        ORDER BY id DESC LIMIT 1
        FOR UPDATE`,
      [phone],
    );
    const otp = rows[0];
    if (!otp) return new HttpError(400, 'Code not found. Request a new code', 'otp_invalid');
    if (Number(otp.expired)) return new HttpError(400, 'Code expired. Request a new code', 'otp_expired');
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      return new HttpError(429, 'Too many wrong attempts. Request a new code', 'otp_locked');
    }
    if (!safeEqual(otpHash(phone, code), otp.code_hash)) {
      await conn.execute('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [otp.id]);
      return new HttpError(400, 'Incorrect code', 'otp_invalid');
    }
    await conn.execute('UPDATE otp_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?', [otp.id]);
    return signIn(conn, phone);
  });
  if (outcome instanceof HttpError) throw outcome;
  return outcome;
}

/** Find or create the user for this phone and issue tokens. Runs inside the caller's transaction. */
async function signIn(conn: PoolConnection, phone: string): Promise<AuthResult> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id, role, is_active, deleted_at, suspended_at FROM users WHERE phone = ? FOR UPDATE',
    [phone],
  );
  let user = rows[0];
  let isNew = false;
  if (!user) {
    const [res] = await conn.execute<ResultSetHeader>("INSERT INTO users (phone, role) VALUES (?, 'renter')", [phone]);
    user = { id: res.insertId, role: 'renter', is_active: 1, deleted_at: null } as RowDataPacket;
    isNew = true;
  }
  if (!user.is_active || user.deleted_at) throw new HttpError(403, 'This account is disabled', 'account_disabled');
  if (user.suspended_at) {
    throw new HttpError(403, 'This account is suspended while our safety team reviews a report. We will contact you.', 'account_suspended');
  }

  // The sign-in screen says "by continuing you confirm you are 18 or older": record when that was confirmed.
  await conn.execute('UPDATE users SET age_confirmed_at = COALESCE(age_confirmed_at, UTC_TIMESTAMP()) WHERE id = ?', [user.id]);
  // Signing in during the deletion grace period cancels the deletion.
  const deletionCancelled = await cancelDeletionOnSignIn(conn, Number(user.id));

  const tokens = await issueTokens(conn, Number(user.id), user.role as Role);
  return { ...tokens, user: { id: Number(user.id), role: user.role as Role, isNew, deletionCancelled } };
}

/** Short-lived access token. Also used after a role change so the new role applies immediately. */
export function signAccessToken(userId: number, role: Role) {
  const accessToken = jwt.sign({ id: userId, role }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });
  return { accessToken, accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60 };
}

async function issueTokens(conn: PoolConnection, userId: number, role: Role) {
  const { accessToken } = signAccessToken(userId, role);
  // Refresh token is random (not a JWT); only its SHA-256 hash is stored.
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await conn.execute(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? DAY)',
    [userId, sha256(refreshToken), env.REFRESH_TOKEN_TTL_DAYS],
  );
  return { accessToken, accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60, refreshToken };
}

// ---------------------------------------------------------------- refresh / logout

/**
 * Rotates the refresh token: the old one is revoked and a new pair is issued.
 * If an already-revoked token is presented again it was probably stolen, so every
 * session of that user is revoked. (Clients must not send two refreshes in parallel.)
 */
export async function refresh(refreshToken: string): Promise<Omit<AuthResult, 'user'> & { user: { id: number; role: Role } }> {
  const outcome = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT rt.id, rt.user_id, rt.revoked_at IS NOT NULL AS revoked, rt.expires_at <= UTC_TIMESTAMP() AS expired,
              u.role, u.is_active, u.deleted_at
         FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
        WHERE rt.token_hash = ?
        FOR UPDATE`,
      [sha256(refreshToken)],
    );
    const row = rows[0];
    const invalid = new HttpError(401, 'Please sign in again', 'invalid_refresh_token');
    if (!row) return invalid;
    if (Number(row.revoked)) {
      await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [row.user_id]);
      return invalid;
    }
    await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [row.id]);
    if (Number(row.expired) || !row.is_active || row.deleted_at) return invalid;

    const userId = Number(row.user_id);
    const tokens = await issueTokens(conn, userId, row.role as Role);
    return { ...tokens, user: { id: userId, role: row.role as Role } };
  });
  if (outcome instanceof HttpError) throw outcome;
  return outcome;
}

/** Revokes the refresh token. Succeeds silently for unknown tokens so it reveals nothing. */
export async function logout(refreshToken: string): Promise<void> {
  await pool.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE token_hash = ? AND revoked_at IS NULL', [
    sha256(refreshToken),
  ]);
}
