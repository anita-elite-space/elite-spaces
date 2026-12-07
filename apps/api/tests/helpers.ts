// Test setup: runs the app against the elite_spaces_test database on a random port.
// Env vars are set before the app is imported, so dotenv (which never overrides) keeps these values.
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.DB_NAME_TEST ?? 'elite_spaces_test';
process.env.OTP_TEST_PHONE = '+919000099999';
process.env.OTP_TEST_CODE = '424242';

export const TEST_PHONE = process.env.OTP_TEST_PHONE;
export const TEST_CODE = process.env.OTP_TEST_CODE;

export interface TestContext {
  baseUrl: string;
  db: typeof import('../src/config/db').pool;
  outbox: typeof import('../src/integrations/sms').testOutbox;
  close: () => Promise<void>;
}

export async function startTestApp(): Promise<TestContext> {
  const { app } = await import('../src/app');
  const { pool } = await import('../src/config/db');
  const { testOutbox } = await import('../src/integrations/sms');

  // Safety net: never wipe a database that is not a test database.
  const [[{ db }]] = (await pool.query('SELECT DATABASE() AS db')) as unknown as [[{ db: string }]];
  if (!db.endsWith('_test')) throw new Error(`Refusing to run tests against database "${db}"`);
  await pool.query('DELETE FROM refresh_tokens');
  await pool.query('DELETE FROM otp_codes');
  await pool.query('DELETE FROM users');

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
