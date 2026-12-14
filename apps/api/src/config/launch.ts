// Launch phases. Phase 1: owners, admins and the BG team only (customers can look at live spaces but not book;
// talent is hidden). Phase 2: BOOKINGS_OPEN=true. Phase 3: TALENT_OPEN=true. Set in the server's .env, then restart.
// Not set: open in development and tests, closed in production.
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../middleware/error';
import { env } from './env';

const flag = (value: 'true' | 'false' | undefined) => (value === undefined ? env.NODE_ENV !== 'production' : value === 'true');

export const launch = {
  get bookingsOpen() {
    return flag(env.BOOKINGS_OPEN);
  },
  get talentOpen() {
    return flag(env.TALENT_OPEN);
  },
};

/** New bookings, payments for them and reschedules: refused until bookings open. */
export function requireBookingsOpen(_req: Request, _res: Response, next: NextFunction) {
  if (!launch.bookingsOpen) return next(new HttpError(403, 'Bookings open soon. Please check back in a few days.', 'bookings_not_open'));
  next();
}

/** Talent, Get Matched, gigs and Showcase: hidden (not found) until talent opens. Staff screens are not affected. */
export function requireTalentOpen(_req: Request, _res: Response, next: NextFunction) {
  if (!launch.talentOpen) return next(new HttpError(404, 'Not found', 'not_found'));
  next();
}
