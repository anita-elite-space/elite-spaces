// Security probes (attacker's view). Every check that fails is listed, and the last test fails if there is any,
// so a weakness that comes back is caught. Runs only against the test database.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
const findings: string[] = [];
const expect = (ok: boolean, what: string) => {
  if (!ok) findings.push(what);
};

before(async () => {
  ctx = await startTestApp();
});
after(async () => {
  if (findings.length) console.log(`\n[security] WEAKNESSES FOUND:\n - ${findings.join('\n - ')}\n`);
  else console.log('\n[security] no weaknesses found\n');
  await ctx.close();
});

async function paidBooking(spaceId: number, renter: { auth: Record<string, string> }, day = 4, time = '10:00') {
  const held = await post(ctx, '/api/bookings/hold', { spaceId, startsAt: istIso(futureDate(day), time), durationMinutes: 60, acceptDamageTerms: true }, renter.auth);
  await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth);
  return held.body.id as string;
}

describe('attacker probes', () => {
  test('authentication: no token, forged tokens', async () => {
    for (const path of ['/api/bookings/mine', '/api/owner/spaces', '/api/admin/dashboard', '/api/notifications']) {
      expect((await get(ctx, path)).status === 401, `no token accepted on ${path}`);
    }
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ id: 1, role: 'admin' })).toString('base64url');
    expect((await get(ctx, '/api/admin/dashboard', { authorization: `Bearer ${header}.${body}.` })).status === 401, 'alg=none token accepted');
    const fake = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${body}`;
    const sig = crypto.createHmac('sha256', 'guessed-secret').update(fake).digest('base64url');
    expect((await get(ctx, '/api/admin/dashboard', { authorization: `Bearer ${fake}.${sig}` })).status === 401, 'token signed with a guessed secret accepted');
  });

  test('roles: customers cannot reach owner or admin areas; staff only their screens', async () => {
    const renter = await createUser(ctx);
    expect((await get(ctx, '/api/owner/spaces', renter.auth)).status === 403, 'customer reached owner area');
    expect((await get(ctx, '/api/admin/spaces', renter.auth)).status === 403, 'customer reached admin area');
    const bg = await createUser(ctx, 'admin', ['properties.verify']);
    for (const path of ['/api/admin/payouts', '/api/admin/audit', '/api/admin/bookings', '/api/admin/admins', '/api/admin/roles']) {
      expect((await get(ctx, path, bg.auth)).status === 403, `BG team reached ${path}`);
    }
    expect((await send(ctx, 'PATCH', '/api/admin/spaces/1', { name: 'x' }, bg.auth)).status === 403, 'BG team could edit a space');
  });

  test('other people’s data (IDOR)', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const victim = await createUser(ctx);
    await ctx.db.execute("UPDATE users SET name = 'Victim Surname', email = 'victim@example.com' WHERE id = ?", [victim.id]);
    const id = await paidBooking(space.id, victim);
    const attacker = await createUser(ctx);
    expect((await get(ctx, `/api/bookings/${id}`, attacker.auth)).status === 404, 'another customer read a booking');
    expect((await post(ctx, `/api/bookings/${id}/cancel`, { expectedRefundPaise: 0 }, attacker.auth)).status === 404, 'another customer cancelled a booking');
    expect((await get(ctx, `/api/bookings/${id}/cancel-preview`, attacker.auth)).status === 404, 'another customer saw a refund preview');
    expect((await post(ctx, `/api/bookings/${id}/reschedule`, { startsAt: istIso(futureDate(5), '12:00') }, attacker.auth)).status === 404, 'another customer moved a booking');
    const ownerView = await get(ctx, `/api/bookings/${id}`, owner.auth);
    expect(ownerView.status === 404 || ownerView.status === 403, 'space owner opened the customer booking endpoint');
    const list = JSON.stringify((await get(ctx, '/api/owner/booking-list?tab=upcoming', owner.auth)).body);
    expect(!list.includes('Surname') && !list.includes('victim@') && !list.includes('amountPaise'), 'owner booking list leaks surname, email or amount');
    const otherOwner = await createUser(ctx, 'owner');
    expect((await get(ctx, `/api/owner/spaces/${space.id}`, otherOwner.auth)).status === 404, 'owner read another owner’s space');
    expect((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { name: 'Hacked' }, otherOwner.auth)).status === 404, 'owner edited another owner’s space');
    const mine = JSON.stringify((await get(ctx, `/api/owner/spaces/${space.id}`, owner.auth)).body);
    expect(!mine.includes('pricePerHourPaise') && !mine.includes('"prices"'), 'owner sees customer prices');
  });

  test('tampering: extra fields, bad numbers, mass assignment, fake payments', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    const renter = await createUser(ctx);
    const base = { spaceId: space.id, startsAt: istIso(futureDate(6), '10:00'), durationMinutes: 60, acceptDamageTerms: true };
    expect((await post(ctx, '/api/bookings/hold', { ...base, amountPaise: 1 }, renter.auth)).status === 400, 'hold accepted a client-chosen price');
    expect((await post(ctx, '/api/bookings/hold', { ...base, durationMinutes: 99999 }, renter.auth)).status === 400, 'hold accepted a huge duration');
    expect((await post(ctx, '/api/bookings/hold', { ...base, startsAt: istIso(futureDate(6), '10:10') }, renter.auth)).status === 400, 'hold accepted an unaligned start');
    expect((await post(ctx, '/api/bookings/hold', { ...base, startsAt: new Date(Date.now() - 3_600_000).toISOString() }, renter.auth)).status === 400, 'hold in the past accepted');
    expect((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { status: 'verified' }, owner.auth)).status === 400, 'owner set the status');
    expect((await send(ctx, 'PATCH', `/api/owner/spaces/${space.id}`, { pricePerHourPaise: 100 }, owner.auth)).status === 400, 'owner set the price');
    const hook = await fetch(`${ctx.baseUrl}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'payment.captured' }) });
    expect(hook.status >= 400, 'webhook accepted without a signature');
    const hook2 = await fetch(`${ctx.baseUrl}/api/payments/webhook`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'deadbeef' }, body: JSON.stringify({ event: 'payment.captured' }),
    });
    expect(hook2.status >= 400, 'webhook accepted with a wrong signature');
    const big = await fetch(`${ctx.baseUrl}/api/faq/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ questionId: 'x'.repeat(2_000_000) }) });
    expect(big.status === 413 || big.status === 400, 'very large body accepted');
  });

  test('injection and hostile input', async () => {
    const renter = await createUser(ctx);
    const inj = await get(ctx, `/api/spaces?locality=${encodeURIComponent("Baner' OR '1'='1")}`);
    expect(inj.status === 200 && inj.body.items.length === 0, 'SQL injection in search changed results');
    expect((await get(ctx, '/api/spaces/photos/..%2F..%2F.env')).status === 404, 'path traversal on photos');
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id, { status: 'draft' });
    const form = new FormData();
    form.append('photos', new Blob(['<svg onload=alert(1)>'], { type: 'image/jpeg' }), 'x.jpg');
    const up = await fetch(`${ctx.baseUrl}/api/owner/spaces/${space.id}/photos`, { method: 'POST', body: form, headers: owner.auth });
    expect(up.status === 400, 'disguised SVG/HTML upload accepted');
    expect((await post(ctx, '/api/support/conversations', { topic: 'booking', message: 'my otp is 123456' }, renter.auth)).status === 400, 'OTP accepted in a support message');
  });

  test('accounts that should no longer work', async () => {
    const owner = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id);
    // Suspended (safety investigation) customer tries to book.
    const suspended = await createUser(ctx);
    await ctx.db.execute('UPDATE users SET suspended_at = UTC_TIMESTAMP() WHERE id = ?', [suspended.id]);
    const hold = await post(ctx, '/api/bookings/hold', { spaceId: space.id, startsAt: istIso(futureDate(7), '10:00'), durationMinutes: 60, acceptDamageTerms: true }, suspended.auth);
    expect(hold.status >= 400, 'a suspended account could book');
    // Deleted account keeps using its last access token.
    const gone = await createUser(ctx);
    await ctx.db.execute('UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [gone.id]);
    expect((await get(ctx, '/api/bookings/mine', gone.auth)).status === 401, 'a deleted account’s token still works (up to 15 minutes)');
    // Staff member removed: old admin token.
    const exStaff = await createUser(ctx, 'admin', ['support.manage']);
    await ctx.db.execute("UPDATE users SET role = 'renter' WHERE id = ?", [exStaff.id]);
    await ctx.db.execute('DELETE FROM admin_permissions WHERE user_id = ?', [exStaff.id]);
    expect((await get(ctx, '/api/admin/support/conversations', exStaff.auth)).status === 403, 'removed staff still reach admin screens');
    expect((await get(ctx, '/api/admin/dashboard', exStaff.auth)).status === 403, 'removed staff still read the admin dashboard (up to 15 minutes)');
  });

  test('no weaknesses', () => {
    assert.deepEqual(findings, []);
  });
});
