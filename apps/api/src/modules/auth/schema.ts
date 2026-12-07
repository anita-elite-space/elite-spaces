import { z } from 'zod';

/**
 * Indian mobile number. Accepts "9876543210", "+91 98765 43210", "919876543210", "09876543210".
 * Output is always normalized to "+919876543210".
 */
export const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .transform((s) => s.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^(?:\+91|91|0)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number'))
  .transform((s) => `+91${s.slice(-10)}`);

export const otpRequestSchema = z.object({ phone: phoneSchema }).strict();

export const otpVerifySchema = z
  .object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  })
  .strict();

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) }).strict();

export type OtpRequestBody = z.infer<typeof otpRequestSchema>;
export type OtpVerifyBody = z.infer<typeof otpVerifySchema>;
export type RefreshBody = z.infer<typeof refreshSchema>;
