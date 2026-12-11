import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { otpRequestLimiter, otpVerifyLimiter, refreshLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { otpRequestSchema, otpVerifySchema, refreshSchema, type OtpRequestBody, type OtpVerifyBody, type RefreshBody } from './schema';
import * as auth from './service';

export const authRoutes = Router();

// Same response whether or not the phone already has an account.
authRoutes.post(
  '/otp/request',
  otpRequestLimiter,
  validateBody(otpRequestSchema),
  asyncHandler(async (req, res) => {
    const { devCode } = await auth.requestOtp((req.body as OtpRequestBody).phone);
    res.status(202).json({ sent: true, expiresInSeconds: auth.OTP_TTL_MINUTES * 60, ...(devCode ? { devCode } : {}) });
  }),
);

authRoutes.post(
  '/otp/verify',
  otpVerifyLimiter,
  validateBody(otpVerifySchema),
  asyncHandler(async (req, res) => {
    const { phone, code } = req.body as OtpVerifyBody;
    res.json(await auth.verifyOtp(phone, code));
  }),
);

authRoutes.post(
  '/refresh',
  refreshLimiter,
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    res.json(await auth.refresh((req.body as RefreshBody).refreshToken));
  }),
);

authRoutes.post(
  '/logout',
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    await auth.logout((req.body as RefreshBody).refreshToken);
    res.status(204).end();
  }),
);
