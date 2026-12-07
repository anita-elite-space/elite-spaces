import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { HttpError } from './error';

export type Role = 'renter' | 'owner' | 'admin';
export interface AuthUser { id: number; role: Role }
declare module 'express-serve-static-core' { interface Request { user?: AuthUser } }

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as unknown as AuthUser;
    if (typeof payload.id !== 'number' || !['renter', 'owner', 'admin'].includes(payload.role)) throw new Error('bad token');
    req.user = { id: payload.id, role: payload.role };
    next();
  } catch {
    next(new HttpError(401, 'Sign in required', 'unauthorized'));
  }
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  req.user && roles.includes(req.user.role) ? next() : next(new HttpError(403, 'Not allowed', 'forbidden'));
