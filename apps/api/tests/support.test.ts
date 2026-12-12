// Customer care chat: users talk to our support team (Admin → Support, permission support.manage).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_OPEN_SUPPORT_CHATS } from '@elite/shared';
import { findSensitiveInfo } from '../src/utils/sensitiveInfo';
import { createUser, get, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let agent: Awaited<ReturnType<typeof createUser>>;
let purgeDueAccounts: () => Promise<number>;

before(async () => {
  ctx = await startTestApp();
  agent = await createUser(ctx, 'admin', ['support.manage']);
  await ctx.db.execute("UPDATE users SET name = 'Priya Agent' WHERE id = ?", [agent.id]);
  ({ purgeDueAccounts } = await import('../src/modules/users/service'));
});
after(async () => {
  await ctx.close();
});

async function startChat(auth: Record<string, string>, message = 'My booking shows held but I paid. Please help.') {
  const res = await post(ctx, '/api/support/conversations', { topic: 'booking', message }, auth);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.id as number;
}

describe('sensitive information filter', () => {
  const blocked: [string, string][] = [
    ['my otp is 482913', 'otp'],
    ['OTP: 4829', 'otp'],
    ['4829 is the OTP', 'otp'],
    ['cvv 123', 'otp'],
    ['card 4111 1111 1111 1111 exp 12/28', 'card'],
    ['aadhaar 2345 6789 0124', 'aadhaar'],
  ];
  for (const [text, kind] of blocked) test(`blocks: ${text}`, () => assert.equal(findSensitiveInfo(text), kind));
  const allowed = [
    'I did not get the OTP for booking 4521',
    'Booking #1234 on 12/12/2026 from 10:00 to 12:00',
    'Call me on +91 98765 43210', // a phone number is not a secret (support may need it)
    'Refund of Rs 1,200 for booking 4521',
    'Pincode 411045',
  ];
  for (const text of allowed) test(`allows: ${text}`, () => assert.equal(findSensitiveInfo(text), null));
});

describe('customer care chat', () => {
  test('a user starts a chat, the team replies as "Elite Spaces support", unread badges work both ways', async () => {
    const user = await createUser(ctx);
    const id = await startChat(user.auth);

    const inbox = await get(ctx, '/api/admin/support?filter=waiting', agent.auth);
    const row = inbox.body.items.find((c: { id: number }) => c.id === id);
    assert.ok(row, 'the new chat is waiting for us');
    assert.equal(row.isNew, true);
    assert.equal(row.unread, 1);
    assert.equal(row.user.id, user.id);
    assert.match(row.user.phoneLast4, /^\d{4}$/);
    assert.equal(row.user.phone, undefined, 'the full phone number is not sent');

    const reply = await post(ctx, `/api/admin/support/${id}/messages`, { message: 'Sorry about that! Checking your payment now.' }, agent.auth);
    assert.equal(reply.status, 201, JSON.stringify(reply.body));

    assert.equal((await get(ctx, '/api/support/unread', user.auth)).body.unread, 1);
    const mine = await get(ctx, `/api/support/conversations/${id}`, user.auth);
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.messages.map((m: { sender: string }) => m.sender), ['user', 'support']);
    assert.ok(mine.body.messages.every((m: { staffName?: string }) => m.staffName === undefined), 'customers never see staff names');
    assert.equal(mine.body.conversation.lastSender, 'support');
    assert.equal((await get(ctx, '/api/support/unread', user.auth)).body.unread, 0, 'opening the chat marks it read');

    // The team sees who answered; the first reply assigned the chat.
    const adminView = await get(ctx, `/api/admin/support/${id}`, agent.auth);
    assert.equal(adminView.body.messages[1].staffName, 'Priya Agent');
    assert.equal(adminView.body.conversation.assignedTo.id, agent.id);
    assert.equal(adminView.body.conversation.isNew, false);
    assert.equal(adminView.body.conversation.waitingForUs, false);

    // ?after returns only newer messages (the chat window polls with it).
    const lastId = mine.body.messages[1].id;
    await post(ctx, `/api/support/conversations/${id}/messages`, { message: 'Thank you!' }, user.auth);
    const newer = await get(ctx, `/api/admin/support/${id}?after=${lastId}`, agent.auth);
    assert.deepEqual(newer.body.messages.map((m: { body: string }) => m.body), ['Thank you!']);
    assert.equal(newer.body.conversation.waitingForUs, true);
  });

  test('users see only their own chats', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const id = await startChat(a.auth);
    assert.equal((await get(ctx, `/api/support/conversations/${id}`, b.auth)).status, 404);
    assert.equal((await post(ctx, `/api/support/conversations/${id}/messages`, { message: 'hi' }, b.auth)).status, 404);
    assert.ok(!(await get(ctx, '/api/support/conversations', b.auth)).body.items.some((c: { id: number }) => c.id === id));
    assert.equal((await get(ctx, '/api/support/conversations')).status, 401, 'sign-in required');
  });

  test('only admins with support.manage can read or answer chats', async () => {
    const user = await createUser(ctx);
    const id = await startChat(user.auth);
    const other = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await get(ctx, '/api/admin/support', other.auth)).status, 403);
    assert.equal((await get(ctx, `/api/admin/support/${id}`, other.auth)).status, 403);
    assert.equal((await post(ctx, `/api/admin/support/${id}/messages`, { message: 'hello' }, other.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/support', user.auth)).status, 403);
  });

  test('OTPs, card numbers and Aadhaar numbers are refused, from users and from staff', async () => {
    const user = await createUser(ctx);
    const res = await post(ctx, '/api/support/conversations', { topic: 'refund', message: 'my otp is 482913' }, user.auth);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'sensitive_info');
    const id = await startChat(user.auth);
    assert.equal((await post(ctx, `/api/support/conversations/${id}/messages`, { message: 'card 4111 1111 1111 1111' }, user.auth)).body.error, 'sensitive_info');
    assert.equal((await post(ctx, `/api/admin/support/${id}/messages`, { message: 'Is your Aadhaar 2345 6789 0124?' }, agent.auth)).body.error, 'sensitive_info');
    const [rows] = (await ctx.db.query('SELECT COUNT(*) AS n FROM support_messages WHERE conversation_id = ?', [id])) as any;
    assert.equal(Number(rows[0].n), 1, 'nothing sensitive was stored');
  });

  test('limits: message length, open chats per person', async () => {
    const user = await createUser(ctx);
    assert.equal((await post(ctx, '/api/support/conversations', { topic: 'other', message: 'x'.repeat(2001) }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/support/conversations', { topic: 'other', message: '   ' }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/support/conversations', { topic: 'nope', message: 'hello' }, user.auth)).status, 400);
    for (let i = 0; i < MAX_OPEN_SUPPORT_CHATS; i++) await startChat(user.auth, `Question ${i}`);
    const extra = await post(ctx, '/api/support/conversations', { topic: 'other', message: 'One more' }, user.auth);
    assert.equal(extra.status, 409);
    assert.equal(extra.body.error, 'too_many_open_chats');
  });

  test('closing and reopening; assign and close are audited', async () => {
    const user = await createUser(ctx);
    const id = await startChat(user.auth);
    assert.equal((await post(ctx, `/api/admin/support/${id}/assign`, {}, agent.auth)).body.assignedTo.id, agent.id);
    const closed = await post(ctx, `/api/admin/support/${id}/close`, {}, agent.auth);
    assert.equal(closed.body.status, 'closed');
    assert.equal((await post(ctx, `/api/admin/support/${id}/close`, {}, agent.auth)).status, 409);
    const [audits] = (await ctx.db.query(
      "SELECT action FROM audit_log WHERE entity = 'support_conversation' AND entity_id = ? ORDER BY id",
      [id],
    )) as any;
    assert.deepEqual(audits.map((a: { action: string }) => a.action), ['support_assign', 'support_close']);

    // The customer writes again: the chat reopens and is waiting for us.
    assert.equal((await post(ctx, `/api/support/conversations/${id}/messages`, { message: 'Still not fixed' }, user.auth)).status, 201);
    const view = await get(ctx, `/api/support/conversations/${id}`, user.auth);
    assert.equal(view.body.conversation.status, 'open');
    assert.ok(view.body.messages.some((m: { sender: string; body: string }) => m.sender === 'system' && m.body === 'Chat reopened'));

    // Customers and owners cannot close chats: only the support team can.
    assert.equal((await post(ctx, `/api/support/conversations/${id}/close`, {}, user.auth)).status, 404);
    assert.equal((await get(ctx, `/api/support/conversations/${id}`, user.auth)).body.conversation.status, 'open');

    // The team can also reopen a closed chat themselves.
    assert.equal((await post(ctx, `/api/admin/support/${id}/close`, {}, agent.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/support/${id}/reopen`, {}, user.auth)).status, 403, 'customers cannot use team actions');
    const reopened = await post(ctx, `/api/admin/support/${id}/reopen`, {}, agent.auth);
    assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
    assert.equal(reopened.body.status, 'open');
    assert.equal((await post(ctx, `/api/admin/support/${id}/reopen`, {}, agent.auth)).body.error, 'chat_open');
    const seen = await get(ctx, `/api/support/conversations/${id}`, user.auth);
    assert.ok(seen.body.messages.some((m: { sender: string; body: string }) => m.sender === 'system' && m.body === 'Chat reopened by our team'));
  });

  test('suspended accounts cannot chat', async () => {
    const user = await createUser(ctx);
    const id = await startChat(user.auth);
    await ctx.db.execute('UPDATE users SET suspended_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
    const res = await post(ctx, `/api/support/conversations/${id}/messages`, { message: 'hello' }, user.auth);
    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'account_suspended');
    assert.equal((await post(ctx, '/api/support/conversations', { topic: 'other', message: 'hello' }, user.auth)).status, 403);
  });

  test('the dashboard counts chats waiting for us', async () => {
    const user = await createUser(ctx);
    await startChat(user.auth);
    const dash = await get(ctx, '/api/admin/dashboard', agent.auth);
    assert.equal(dash.status, 200);
    assert.ok(dash.body.supportWaiting >= 1);
    assert.ok(dash.body.supportNew >= 1);
  });

  test('account deletion removes the chats and their messages', async () => {
    const user = await createUser(ctx);
    const id = await startChat(user.auth);
    await post(ctx, `/api/admin/support/${id}/messages`, { message: 'Hello from support' }, agent.auth);
    await ctx.db.execute('UPDATE users SET deletion_requested_at = UTC_TIMESTAMP() - INTERVAL 15 DAY WHERE id = ?', [user.id]);
    assert.ok((await purgeDueAccounts()) >= 1);
    const [c] = (await ctx.db.query('SELECT COUNT(*) AS n FROM support_conversations WHERE id = ?', [id])) as any;
    const [m] = (await ctx.db.query('SELECT COUNT(*) AS n FROM support_messages WHERE conversation_id = ?', [id])) as any;
    assert.equal(Number(c[0].n), 0);
    assert.equal(Number(m[0].n), 0);
  });
});
