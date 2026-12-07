import { Router } from 'express';

export const authRoutes = Router();
// Planned endpoints:
// POST /otp/request  - send OTP (rate limited)
// POST /otp/verify   - verify OTP, return access + refresh tokens
// POST /refresh
// POST /logout
