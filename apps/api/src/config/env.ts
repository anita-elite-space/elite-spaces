import 'dotenv/config';
import { z } from 'zod';

/** `KEY=` in a .env file arrives as ''; treat it as not set. */
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().default(3306),
  DB_USER: z.string(),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string(),
  JWT_ACCESS_SECRET: z.string().min(8),
  JWT_REFRESH_SECRET: z.string().min(8),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // Store-reviewer login: both must be set to enable it. Phone in +91XXXXXXXXXX form, code 6 digits.
  OTP_TEST_PHONE: z.preprocess(emptyToUndefined, z.string().regex(/^\+91[6-9]\d{9}$/).optional()),
  OTP_TEST_CODE: z.preprocess(emptyToUndefined, z.string().regex(/^\d{6}$/).optional()),
  // Razorpay (Dashboard → Account & Settings → API Keys, and Webhooks). All three are required in production.
  // Without keys (development/tests) a fake Razorpay is used: no real money moves.
  RAZORPAY_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  RAZORPAY_KEY_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  RAZORPAY_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(8).optional()),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  /** Key for phone-number fingerprints (blocked talent). Optional: derived from JWT_REFRESH_SECRET if empty. Never change it once set. */
  PHONE_HASH_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  // File storage: a local folder in development/tests, an S3-compatible bucket (Lightsail Object Storage) in production.
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('storage'),
  S3_BUCKET: z.preprocess(emptyToUndefined, z.string().optional()),
  S3_REGION: z.preprocess(emptyToUndefined, z.string().default('ap-south-1')),
  /** Only for non-AWS S3 services (e.g. R2). Leave empty for Lightsail/AWS. */
  S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
  S3_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  S3_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  /** ClamAV daemon (clamd) for the virus check on uploads. Required in production; empty = no scanning (development). */
  CLAMAV_HOST: z.preprocess(emptyToUndefined, z.string().optional()),
  // SMS (MSG91, DLT-registered). Login codes go through a MSG91 Flow template linked to the DLT template.
  // Required in production; empty in development = the code is shown on screen and in the log instead.
  MSG91_AUTH_KEY: z.preprocess(emptyToUndefined, z.string().min(10).optional()),
  MSG91_OTP_TEMPLATE_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Name of the variable in the MSG91 template that holds the code (##otp## by default). */
  MSG91_OTP_VAR: z.preprocess(emptyToUndefined, z.string().regex(/^[A-Za-z0-9_]{1,30}$/).default('otp')),
  /** Only for tests: a local stand-in for MSG91. Leave empty. */
  MSG91_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().default('https://control.msg91.com')),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  /**
   * Launch phases (see docs/runbook.md): customers can book spaces / talent and Get Matched are public.
   * "true" or "false". Not set: open in development and tests, CLOSED in production (so nothing opens by mistake).
   */
  BOOKINGS_OPEN: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),
  TALENT_OPEN: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),
});

export const env = schema
  .superRefine((e, ctx) => {
    if (e.STORAGE_DRIVER === 's3' && (!e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({ code: 'custom', message: 'STORAGE_DRIVER=s3 needs S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY', path: ['S3_BUCKET'] });
    }
    if (e.NODE_ENV === 'production' && (!e.RAZORPAY_KEY_ID || !e.RAZORPAY_KEY_SECRET || !e.RAZORPAY_WEBHOOK_SECRET)) {
      ctx.addIssue({ code: 'custom', message: 'Production needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET', path: ['RAZORPAY_KEY_ID'] });
    }
    if (e.NODE_ENV === 'production' && e.STORAGE_DRIVER !== 's3') {
      ctx.addIssue({ code: 'custom', message: 'Production must use STORAGE_DRIVER=s3 (Lightsail Object Storage)', path: ['STORAGE_DRIVER'] });
    }
    if (e.NODE_ENV === 'production' && (!e.MSG91_AUTH_KEY || !e.MSG91_OTP_TEMPLATE_ID)) {
      ctx.addIssue({ code: 'custom', message: 'Production needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID (login codes by SMS, see docs/runbook.md)', path: ['MSG91_AUTH_KEY'] });
    }
    if (e.NODE_ENV === 'production' && !e.CLAMAV_HOST) {
      ctx.addIssue({ code: 'custom', message: 'Production needs CLAMAV_HOST (virus check on uploads, see docs/runbook.md)', path: ['CLAMAV_HOST'] });
    }
  })
  .parse(process.env);
