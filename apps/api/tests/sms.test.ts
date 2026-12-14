// Login codes by SMS through MSG91 (Flow API), tested against a local stand-in for MSG91: what is sent, that the
// code then signs in, and what happens when MSG91 fails (clear message, unsent code removed, no waiting).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { post, randomPhone, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let env: typeof import('../src/config/env').env;
let server: http.Server;
let fail = false;
const received: { authkey: string | undefined; body: { template_id: string; short_url: string; recipients: Record<string, string>[] } }[] = [];

before(async () => {
  ctx = await startTestApp();
  env = (await import('../src/config/env')).env;
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      if (req.url !== '/api/v5/flow/' || req.method !== 'POST') {
        res.writeHead(404).end();
        return;
      }
      received.push({ authkey: req.headers.authkey as string | undefined, body: JSON.parse(raw) });
      res.writeHead(fail ? 401 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(fail ? { type: 'error', message: 'Authentication failure' } : { type: 'success', message: '3463...' }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  env.MSG91_AUTH_KEY = 'test-auth-key-123';
  env.MSG91_OTP_TEMPLATE_ID = 'tmpl_login_code';
  env.MSG91_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  env.MSG91_AUTH_KEY = undefined;
  env.MSG91_OTP_TEMPLATE_ID = undefined;
  await new Promise((r) => server.close(r));
  await ctx.close();
});

describe('login codes by SMS (MSG91)', () => {
  test('the code goes to MSG91 with the template and the number, and then signs in', async () => {
    const phone = randomPhone();
    const before = ctx.outbox.length;
    const res = await post(ctx, '/api/auth/otp/request', { phone });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    assert.equal(res.body.devCode, undefined, 'never returned outside development');
    assert.equal(ctx.outbox.length, before, 'sent through MSG91, not the test outbox');

    const sent = received.at(-1)!;
    assert.equal(sent.authkey, 'test-auth-key-123');
    assert.equal(sent.body.template_id, 'tmpl_login_code');
    assert.equal(sent.body.recipients[0].mobiles, `91${phone}`, 'country code, no plus');
    const code = sent.body.recipients[0].otp;
    assert.match(code, /^\d{6}$/);

    const signedIn = await post(ctx, '/api/auth/otp/verify', { phone, code });
    assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
    assert.ok(signedIn.body.accessToken);
  });

  test('if MSG91 fails: a clear message, the unsent code is removed and the person can try again at once', async () => {
    const phone = randomPhone();
    fail = true;
    try {
      const res = await post(ctx, '/api/auth/otp/request', { phone });
      assert.equal(res.status, 503);
      assert.equal(res.body.error, 'sms_failed');
      const [[left]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM otp_codes WHERE phone = ?', [`+91${phone}`])) as any;
      assert.equal(Number(left.n), 0, 'unsent code removed');
    } finally {
      fail = false;
    }
    const retry = await post(ctx, '/api/auth/otp/request', { phone });
    assert.equal(retry.status, 202, 'no resend wait after a failed send');
  });
});
