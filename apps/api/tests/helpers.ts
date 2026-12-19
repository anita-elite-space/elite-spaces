// Test setup: runs the app against the elite_spaces_test database on a random port.
// Env vars are set before the app is imported, so dotenv (which never overrides) keeps these values.
import crypto from 'node:crypto';
import { ADMIN_PERMISSIONS } from '@elite/shared';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.DB_NAME_TEST ?? 'elite_spaces_test';
process.env.OTP_TEST_PHONE = '+919000099999';
process.env.OTP_TEST_CODE = '424242';
// Uploaded files go to a throw-away folder (git-ignored), emptied at the start of each test file.
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = 'storage-test';

export const TEST_PHONE = process.env.OTP_TEST_PHONE;
export const TEST_CODE = process.env.OTP_TEST_CODE;

export interface TestContext {
  baseUrl: string;
  db: typeof import('../src/config/db').pool;
  outbox: typeof import('../src/integrations/sms').testOutbox;
  close: () => Promise<void>;
}

export async function startTestApp(): Promise<TestContext> {
  // Tests do not depend on the local launch phase in .env: bookings and talent are open unless a test closes them.
  const { env } = await import('../src/config/env');
  env.BOOKINGS_OPEN = undefined;
  env.TALENT_OPEN = undefined;
  // Never send real SMS from tests, even if .env has MSG91 keys (sms.test.ts uses a local stand-in).
  env.MSG91_AUTH_KEY = undefined;
  env.MSG91_OTP_TEMPLATE_ID = undefined;
  const { app } = await import('../src/app');
  const { pool } = await import('../src/config/db');
  const { testOutbox } = await import('../src/integrations/sms');

  // Safety net: never wipe a database that is not a test database.
  const [[{ db }]] = (await pool.query('SELECT DATABASE() AS db')) as unknown as [[{ db: string }]];
  if (!db.endsWith('_test')) throw new Error(`Refusing to run tests against database "${db}"`);
  for (const table of [
    'support_messages', 'support_conversations', 'talent_emergency_contacts', 'incident_files', 'incident_events', 'incidents', 'showcase_likes', 'showcase_saves', 'gig_applications', 'gigs', 'match_shortlist', 'match_requests', 'talent_enquiries', 'talent_videos', 'talent_media', 'talent_profiles', 'reviews', 'payouts', 'payment_events', 'refunds', 'payments', 'damage_claim_files', 'damage_claims', 'booking_checkin_files', 'booking_dispute_files', 'booking_disputes', 'space_verification_files', 'space_verifications', 'booking_slots', 'bookings', 'availability_blocks', 'availability_rules', 'space_rules', 'equipment',
    'space_photos', 'spaces', 'refresh_tokens', 'otp_codes', 'device_tokens', 'audit_log', 'admin_permissions', 'admin_user_roles', 'notifications', 'blocked_talent_phones', 'users',
  ]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  // Built-in staff roles stay (migration 069); roles tests created go.
  await pool.query('DELETE FROM admin_roles WHERE builtin_key IS NULL');
  // Keep the areas created by migration 002; remove ones tests added (names start with "T-").
  await pool.query("DELETE FROM localities WHERE name LIKE 'T-%'");

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db: pool,
    outbox: testOutbox,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    },
  };
}

/** A random valid Indian mobile number, as the user would type it (10 digits). */
export const randomPhone = () => `9${crypto.randomInt(100_000_000, 1_000_000_000)}`;

export async function post(ctx: TestContext, path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(ctx.baseUrl + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

export async function get(ctx: TestContext, path: string, headers: Record<string, string> = {}) {
  const res = await fetch(ctx.baseUrl + path, { headers });
  return { status: res.status, body: await res.json() };
}

// ---------------------------------------------------------------- fixtures

export type TestRole = 'renter' | 'owner' | 'admin';

/** Every admin permission (always the full shared list, so new permissions are included automatically). */
export const ALL_PERMISSIONS: string[] = [...ADMIN_PERMISSIONS];

/**
 * Inserts a user directly and returns a valid access token for them.
 * Admins get every permission unless a list is given.
 */
export async function createUser(ctx: TestContext, role: TestRole = 'renter', permissions: string[] = ALL_PERMISSIONS, opts: { conduct?: boolean } = {}) {
  const { env } = await import('../src/config/env');
  const jwt = (await import('jsonwebtoken')).default;
  // Test users have accepted the current Code of Conduct unless a test says otherwise.
  const { CONDUCT_VERSION } = await import('@elite/shared');
  const [res] = (await ctx.db.execute('INSERT INTO users (phone, role, conduct_version, conduct_accepted_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [
    `+91${randomPhone()}`,
    role,
    opts.conduct === false ? null : CONDUCT_VERSION,
  ])) as any;
  const id = Number(res.insertId);
  if (role === 'admin' && permissions.length) {
    await ctx.db.query('INSERT INTO admin_permissions (user_id, permission) VALUES ?', [permissions.map((p) => [id, p])]);
  }
  const token = jwt.sign({ id, role }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: 900 });
  return { id, token, auth: { authorization: `Bearer ${token}` } };
}

/** Pincodes of the starting areas (migration 072). */
export const PINCODE_OF: Record<string, string> = { Baner: '411045', Kothrud: '411038', 'Koregaon Park': '411001', 'Viman Nagar': '411014', Aundh: '411007' };

export interface SpaceFixture {
  name?: string;
  locality?: string;
  spaceType?: string;
  pincode?: string | null;
  pricePerHourPaise?: number;
  /** Refundable deposit (0 unless a test asks for one). */
  depositPaise?: number;
  minBookingMinutes?: number;
  bufferMinutes?: number;
  status?: 'draft' | 'pending_review' | 'verified' | 'suspended';
  open?: string; // local time, every day
  close?: string;
}

/** Inserts a space (verified, open 07:00-22:00 every day by default) owned by ownerId. */
export async function createSpace(ctx: TestContext, ownerId: number, f: SpaceFixture = {}) {
  const slug = `space-${crypto.randomUUID().slice(0, 8)}`;
  const [res] = (await ctx.db.execute(
    `INSERT INTO spaces (owner_id, name, slug, space_type, activities, area_sqft, capacity, access_note, pincode, locality, address, price_per_hour_paise, deposit_paise,
                         min_booking_minutes, buffer_minutes, status)
     VALUES (?, ?, ?, ?, ?, 800, 30, 'Key at the reception desk.', ?, ?, 'Test address', ?, ?, ?, ?, ?)`,
    [
      ownerId, f.name ?? 'Test Studio', slug, f.spaceType ?? 'dance', f.spaceType ?? 'dance', f.pincode ?? PINCODE_OF[f.locality ?? 'Baner'] ?? null, f.locality ?? 'Baner',
      f.pricePerHourPaise ?? 60_000, f.depositPaise ?? 0, f.minBookingMinutes ?? 60, f.bufferMinutes ?? 0, f.status ?? 'verified',
    ],
  )) as any;
  const id = Number(res.insertId);
  for (let weekday = 0; weekday < 7; weekday++) {
    await ctx.db.execute('INSERT INTO availability_rules (space_id, weekday, open_time, close_time) VALUES (?, ?, ?, ?)', [
      id, weekday, f.open ?? '07:00', f.close ?? '22:00',
    ]);
  }
  return { id, slug };
}

/** A local (Asia/Kolkata) date N days from today, "YYYY-MM-DD". */
export function futureDate(daysAhead: number): string {
  return new Date(Date.now() + 330 * 60_000 + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

/** ISO UTC timestamp of a local (Asia/Kolkata) date and "HH:MM". */
export function istIso(date: string, hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, m) - 330 * 60_000).toISOString();
}

/** Any method with a JSON body (PUT, PATCH, DELETE). */
export async function send(ctx: TestContext, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(ctx.baseUrl + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** A small JPEG made in memory (optionally with GPS data in its EXIF, to check it gets removed). */
export async function testJpeg(opts: { gps?: boolean; color?: string } = {}): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  let img = sharp({ create: { width: 640, height: 480, channels: 3, background: opts.color ?? '#5533aa' } }).jpeg();
  if (opts.gps) img = img.withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 0/1' } });
  return img.toBuffer();
}

/** Uploads studio photos (multipart field "photos") to an owner or admin photo endpoint. */
export async function uploadSpacePhotos(ctx: TestContext, path: string, headers: Record<string, string>, files: Buffer[]) {
  const form = new FormData();
  files.forEach((data, i) => form.append('photos', new Blob([data], { type: 'image/jpeg' }), `photo-${i}.jpg`));
  const res = await fetch(`${ctx.baseUrl}${path}`, { method: 'POST', body: form, headers });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

/** The owner's expected rates needed before "Send for review" (morning, afternoon, evening). */
export const SAMPLE_OWNER_RATES = [
  { slot: 'morning', expectedPaise: 50_000, maxDiscountPercent: 10 },
  { slot: 'afternoon', expectedPaise: 50_000, maxDiscountPercent: 10 },
  { slot: 'evening', expectedPaise: 60_000, maxDiscountPercent: 5 },
];
export async function setOwnerRates(ctx: TestContext, spaceId: number, headers: Record<string, string>) {
  return send(ctx, 'PUT', `/api/owner/spaces/${spaceId}/rates`, { rates: SAMPLE_OWNER_RATES, acceptPricingTerms: true }, headers);
}

/**
 * Marks a space's owner & property as verified (tests skip the document upload and site visit). A space that is
 * with the BG team ('pending_review') moves on to final approval ('bg_approved'), as if the BG team sent it forward.
 * property-verification.test.ts covers the real BG flow.
 */
export async function markPropertyVerified(ctx: TestContext, spaceId: number) {
  await ctx.db.execute(
    "INSERT INTO space_verifications (space_id, status, verified_at) VALUES (?, 'verified', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE status = 'verified', verified_at = UTC_TIMESTAMP()",
    [spaceId],
  );
  await ctx.db.execute("UPDATE spaces SET status = 'bg_approved', bg_verified_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'pending_review'", [spaceId]);
}

/**
 * "Send for review" for tests about other things: marks the property verified first, so the verification
 * documents (sent with the space) are not needed. property-verification.test.ts covers the real flow.
 */
export async function sendForReview(ctx: TestContext, spaceId: number, body: object, headers: Record<string, string>) {
  await markPropertyVerified(ctx, spaceId);
  return post(ctx, `/api/owner/spaces/${spaceId}/submit`, body, headers);
}
