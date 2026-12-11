import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { get, post, randomPhone, startTestApp, TEST_CODE, TEST_PHONE, type TestContext } from './helpers';

let ctx: TestContext;
before(async () => {
  ctx = await startTestApp();
});
after(async () => {
  await ctx.close();
});

/** Requests an OTP and returns the code from the test SMS outbox. */
async function requestCode(phone: string): Promise<string> {
  const res = await post(ctx, '/api/auth/otp/request', { phone });
  assert.equal(res.status, 202);
  const msg = ctx.outbox.findLast((m) => m.to === `+91${phone.slice(-10)}`);
  assert.ok(msg, 'OTP SMS was sent');
  return msg.body.match(/\b(\d{6})\b/)![1];
}

const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

async function signIn(phone = randomPhone()) {
  const code = await requestCode(phone);
  const res = await post(ctx, '/api/auth/otp/verify', { phone, code });
  assert.equal(res.status, 200);
  return res.body as { accessToken: string; refreshToken: string; user: { id: number; role: string; isNew: boolean } };
}

describe('POST /api/auth/otp/request', () => {
  test('rejects an invalid phone number', async () => {
    const res = await post(ctx, '/api/auth/otp/request', { phone: '12345' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'validation');
  });

  test('stores only a SHA-256 hash of the code, with a 5-minute expiry', async () => {
    const phone = randomPhone();
    const code = await requestCode(phone);
    const [[row]] = (await ctx.db.query(
      'SELECT code_hash, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), expires_at) AS secs FROM otp_codes WHERE phone = ?',
      [`+91${phone}`],
    )) as any;
    assert.notEqual(row.code_hash, code);
    assert.match(row.code_hash, /^[0-9a-f]{64}$/);
    assert.ok(row.secs > 290 && row.secs <= 300, `expiry is ~5 minutes (got ${row.secs}s)`);
  });

  test('asking again within 60 seconds is rate limited', async () => {
    const phone = randomPhone();
    await requestCode(phone);
    const res = await post(ctx, '/api/auth/otp/request', { phone });
    assert.equal(res.status, 429);
    assert.equal(res.body.error, 'otp_cooldown');
  });
});

describe('POST /api/auth/otp/verify', () => {
  test('expired OTP is rejected', async () => {
    const phone = randomPhone();
    const code = await requestCode(phone);
    await ctx.db.execute('UPDATE otp_codes SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE phone = ?', [`+91${phone}`]);
    const res = await post(ctx, '/api/auth/otp/verify', { phone, code });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'otp_expired');
  });

  test('wrong OTP is rejected and counted', async () => {
    const phone = randomPhone();
    const code = await requestCode(phone);
    const res = await post(ctx, '/api/auth/otp/verify', { phone, code: wrongCode(code) });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'otp_invalid');
    const [[row]] = (await ctx.db.query('SELECT attempts FROM otp_codes WHERE phone = ?', [`+91${phone}`])) as any;
    assert.equal(row.attempts, 1);
  });

  test('after 5 wrong attempts even the correct code is refused', async () => {
    const phone = randomPhone();
    const code = await requestCode(phone);
    for (let i = 0; i < 5; i++) {
      const res = await post(ctx, '/api/auth/otp/verify', { phone, code: wrongCode(code) });
      assert.equal(res.status, 400, `attempt ${i + 1}`);
    }
    const res = await post(ctx, '/api/auth/otp/verify', { phone, code });
    assert.equal(res.status, 429);
    assert.equal(res.body.error, 'otp_locked');
  });

  test('successful verify creates the user, returns tokens and consumes the code', async () => {
    const phone = randomPhone();
    const code = await requestCode(phone);
    const res = await post(ctx, '/api/auth/otp/verify', { phone, code });
    assert.equal(res.status, 200);
    assert.ok(res.body.accessToken);
    assert.ok(res.body.refreshToken);
    assert.equal(res.body.accessTokenExpiresIn, 15 * 60);
    assert.deepEqual({ role: res.body.user.role, isNew: res.body.user.isNew }, { role: 'renter', isNew: true });

    // Only the hash of the refresh token is stored.
    const hash = crypto.createHash('sha256').update(res.body.refreshToken).digest('hex');
    const [tokens] = (await ctx.db.query('SELECT token_hash FROM refresh_tokens WHERE user_id = ?', [res.body.user.id])) as any;
    assert.deepEqual(tokens.map((t: any) => t.token_hash), [hash]);

    // The same code cannot be used twice.
    const again = await post(ctx, '/api/auth/otp/verify', { phone, code });
    assert.equal(again.status, 400);

    // Signing in again later returns the same user, not a new one.
    await ctx.db.execute('UPDATE otp_codes SET created_at = created_at - INTERVAL 2 MINUTE WHERE phone = ?', [`+91${phone}`]);
    const second = await post(ctx, '/api/auth/otp/verify', { phone, code: await requestCode(phone) });
    assert.equal(second.body.user.id, res.body.user.id);
    assert.equal(second.body.user.isNew, false);
  });

  test('store-reviewer test phone signs in with OTP_TEST_CODE and sends no SMS', async () => {
    const sentBefore = ctx.outbox.length;
    assert.equal((await post(ctx, '/api/auth/otp/request', { phone: TEST_PHONE })).status, 202);
    assert.equal(ctx.outbox.length, sentBefore);
    const wrong = await post(ctx, '/api/auth/otp/verify', { phone: TEST_PHONE, code: '000000' });
    assert.equal(wrong.status, 400);
    const ok = await post(ctx, '/api/auth/otp/verify', { phone: TEST_PHONE, code: TEST_CODE });
    assert.equal(ok.status, 200);
  });
});

describe('POST /api/auth/refresh and /logout', () => {
  test('refresh rotates the token; the old one stops working', async () => {
    const { refreshToken } = await signIn();
    const res = await post(ctx, '/api/auth/refresh', { refreshToken });
    assert.equal(res.status, 200);
    assert.ok(res.body.accessToken);
    assert.notEqual(res.body.refreshToken, refreshToken);

    const me = await get(ctx, '/api/users/me', { authorization: `Bearer ${res.body.accessToken}` });
    assert.equal(me.status, 200);

    const reused = await post(ctx, '/api/auth/refresh', { refreshToken });
    assert.equal(reused.status, 401);
  });

  test('reusing an old refresh token revokes all sessions of that user', async () => {
    const { refreshToken: first } = await signIn();
    const { body: rotated } = await post(ctx, '/api/auth/refresh', { refreshToken: first });
    assert.equal((await post(ctx, '/api/auth/refresh', { refreshToken: first })).status, 401);
    assert.equal((await post(ctx, '/api/auth/refresh', { refreshToken: rotated.refreshToken })).status, 401);
  });

  test('expired refresh token is rejected', async () => {
    const { refreshToken, user } = await signIn();
    await ctx.db.execute('UPDATE refresh_tokens SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE user_id = ?', [user.id]);
    assert.equal((await post(ctx, '/api/auth/refresh', { refreshToken })).status, 401);
  });

  test('logout revokes the refresh token', async () => {
    const { refreshToken } = await signIn();
    assert.equal((await post(ctx, '/api/auth/logout', { refreshToken })).status, 204);
    assert.equal((await post(ctx, '/api/auth/refresh', { refreshToken })).status, 401);
  });
});

describe('GET /api/users/me', () => {
  test('without a token returns 401', async () => {
    const res = await get(ctx, '/api/users/me');
    assert.equal(res.status, 401);
    assert.equal(res.body.error, 'unauthorized');
  });

  test('with an invalid token returns 401', async () => {
    const res = await get(ctx, '/api/users/me', { authorization: 'Bearer not-a-real-token' });
    assert.equal(res.status, 401);
  });

  test('with a valid token returns only the signed-in user', async () => {
    const phone = randomPhone();
    const { accessToken, user } = await signIn(phone);
    const res = await get(ctx, '/api/users/me', { authorization: `Bearer ${accessToken}` });
    assert.equal(res.status, 200);
    assert.equal(res.body.id, user.id);
    assert.equal(res.body.phone, `+91${phone}`);
    assert.equal(res.body.role, 'renter');
  });
  test('the sign-in code is never returned outside development (here: tests)', async () => {
    const res = await post(ctx, '/api/auth/otp/request', { phone: randomPhone() });
    assert.equal(res.status, 202);
    assert.equal(res.body.devCode, undefined);
  });
});
