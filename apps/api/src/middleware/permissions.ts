import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import type { AdminPermission } from '@elite/shared';
import { pool } from '../config/db';
import { HttpError } from './error';

declare module 'express-serve-static-core' {
  interface Request {
    permissions?: AdminPermission[];
  }
}

/** Current permissions of an admin, read fresh from the database (revocations apply immediately). */
export async function loadPermissions(userId: number): Promise<AdminPermission[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT p.permission FROM admin_effective_permissions p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.role = 'admin' AND u.deleted_at IS NULL",
    [userId],
  );
  return rows.map((r) => r.permission as AdminPermission);
}

/** Allows the request if the signed-in admin has at least one of the given permissions. Use after requireAuth. */
export const requirePermission =
  (...anyOf: AdminPermission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || req.user.role !== 'admin') return next(new HttpError(403, 'Not allowed', 'forbidden'));
    const check = (perms: AdminPermission[]) =>
      anyOf.some((p) => perms.includes(p)) ? next() : next(new HttpError(403, 'You do not have permission for this', 'missing_permission'));
    if (req.permissions) return check(req.permissions);
    loadPermissions(req.user.id)
      .then((perms) => {
        req.permissions = perms;
        check(perms);
      })
      .catch(next);
  };
