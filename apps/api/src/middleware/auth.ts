import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { env } from '../config/env';
import { HttpError } from './error';

export type Role = 'renter' | 'owner' | 'admin';
/** suspended: on hold during a safety investigation (can read, cannot book or reschedule). */
export interface AuthUser { id: number; role: Role; suspended?: boolean }
declare module 'express-serve-static-core' { interface Request { user?: AuthUser } }

function tokenUserId(token: string): number | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as unknown as AuthUser;
    return typeof payload.id === 'number' && ['renter', 'owner', 'admin'].includes(payload.role) ? payload.id : null;
  } catch {
    return null;
  }
}

/**
 * The account behind a valid token, checked in the database on every request: deleted, deletion-requested and
 * banned accounts are refused at once (not only when the 15-minute token expires), and the role comes from the
 * database, so a removed staff member loses access immediately. Returns null if the account cannot be used.
 */
async function liveUser(id: number): Promise<AuthUser | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT role, is_active, deleted_at, deletion_requested_at, suspended_at FROM users WHERE id = ?',
    [id],
  );
  const u = rows[0];
  if (!u || u.deleted_at || u.deletion_requested_at || !Number(u.is_active)) return null;
  return { id, role: u.role as Role, suspended: Boolean(u.suspended_at) };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const id = tokenUserId(header.startsWith('Bearer ') ? header.slice(7) : '');
  if (id === null) return next(new HttpError(401, 'Sign in required', 'unauthorized'));
  liveUser(id).then(
    (user) => {
      if (!user) return next(new HttpError(401, 'Sign in required', 'unauthorized'));
      req.user = user;
      next();
    },
    (err) => next(err),
  );
}

/** Suspended accounts (safety review) cannot book, pay for new bookings or reschedule. */
export function requireNotSuspended(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.suspended) return next(new HttpError(403, 'Your account is on hold while our team reviews a report. Please contact support.', 'account_suspended'));
  next();
}

/** Reads the signed-in user if a valid token is sent, but never rejects the request (public pages with personal touches). */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  // An expired or bad token, or an account that can no longer be used, just means "not signed in" here.
  const id = header.startsWith('Bearer ') ? tokenUserId(header.slice(7)) : null;
  if (id === null) return next();
  liveUser(id).then(
    (user) => {
      if (user) req.user = user;
      next();
    },
    (err) => next(err),
  );
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  req.user && roles.includes(req.user.role) ? next() : next(new HttpError(403, 'Not allowed', 'forbidden'));
