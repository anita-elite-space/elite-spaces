import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

// Per-IP limits. Per-phone limits for OTP live in the auth service (stored in MySQL).
// Off in tests so tests can make many requests from 127.0.0.1.
const skip = () => env.NODE_ENV === 'test';
const common = { standardHeaders: true, legacyHeaders: false, skip } as const;

export const generalLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 120 });
export const otpRequestLimiter = rateLimit({ ...common, windowMs: 10 * 60_000, limit: 10 });
export const otpVerifyLimiter = rateLimit({ ...common, windowMs: 10 * 60_000, limit: 20 });
export const refreshLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 30 });
/** FAQ chat counts (views, "Did this help?"). */
export const faqLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 60 });
export const uploadLimiter = rateLimit({ ...common, windowMs: 10 * 60_000, limit: 20 });
