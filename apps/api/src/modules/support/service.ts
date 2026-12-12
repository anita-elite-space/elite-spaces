// Customer care chat between a signed-in user and our support team (Admin → Support, permission support.manage).
// - Customers see team replies as "Elite Spaces support", never the staff member's name.
// - OTPs, PINs, card numbers and full Aadhaar numbers are refused (utils/sensitiveInfo).
// - Suspended, banned or deleting accounts cannot chat. Chats are deleted with the account (users/purgeOne).
// - Assigning and closing chats go to audit_log; message text never does.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  MAX_OPEN_SUPPORT_CHATS,
  MAX_SUPPORT_MESSAGES_PER_HOUR,
  type AdminSupportConversation,
  type SupportConversation,
  type SupportMessage,
} from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { findSensitiveInfo, SENSITIVE_MESSAGE } from '../../utils/sensitiveInfo';
import { notify } from '../notifications/service';
import type { AdminStartBody, StartBody, SupportFilter } from './schema';

const MESSAGE_PAGE = 200;

function assertSafeText(text: string): void {
  if (findSensitiveInfo(text)) throw new HttpError(400, SENSITIVE_MESSAGE, 'sensitive_info');
}

/** Locks the user row and refuses accounts that may not use the chat. */
async function assertCanChat(conn: PoolConnection, userId: number): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT is_active, suspended_at, deleted_at, deletion_requested_at FROM users WHERE id = ? FOR UPDATE',
    [userId],
  );
  const u = rows[0];
  if (!u || !u.is_active || u.deleted_at || u.deletion_requested_at) throw new HttpError(401, 'Sign in required', 'unauthorized');
  if (u.suspended_at) throw new HttpError(403, 'Your account is on hold while our team reviews a report.', 'account_suspended');
}

async function assertMessageRate(conn: PoolConnection, userId: number): Promise<void> {
  const [[row]] = await conn.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM support_messages WHERE sender_id = ? AND sender = 'user' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR",
    [userId],
  );
  if (Number(row.n) >= MAX_SUPPORT_MESSAGES_PER_HOUR) {
    throw new HttpError(429, 'You have sent many messages in the last hour. Please wait a little for our reply.', 'too_many_messages');
  }
}

async function assertOpenLimit(conn: PoolConnection, userId: number): Promise<void> {
  const [[row]] = await conn.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM support_conversations WHERE user_id = ? AND status = 'open'",
    [userId],
  );
  if (Number(row.n) >= MAX_OPEN_SUPPORT_CHATS) {
    throw new HttpError(409, `You already have ${MAX_OPEN_SUPPORT_CHATS} open chats. Please continue in one of them.`, 'too_many_open_chats');
  }
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const LAST_MESSAGE_SQL = `(SELECT LEFT(m.body, 140) FROM support_messages m WHERE m.conversation_id = c.id AND m.sender <> 'system' ORDER BY m.id DESC LIMIT 1)`;

function toConversation(r: RowDataPacket, unread: number): SupportConversation {
  return {
    id: Number(r.id),
    topic: r.topic,
    status: r.status,
    lastSender: r.last_sender,
    startedBy: r.started_by ?? 'user',
    lastMessageAt: (r.last_message_at as Date).toISOString(),
    lastMessage: r.last_message ?? null,
    unread,
    createdAt: (r.created_at as Date).toISOString(),
    closedAt: iso(r.closed_at),
  };
}

async function messagesOf(conversationId: number, after: number | undefined, forAdmin: boolean): Promise<SupportMessage[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM (
       SELECT m.id, m.sender, m.body, m.created_at, u.name AS staff_name
         FROM support_messages m LEFT JOIN users u ON u.id = m.sender_id AND m.sender = 'support'
        WHERE m.conversation_id = ? AND m.id > ?
        ORDER BY m.id DESC LIMIT ${MESSAGE_PAGE}
     ) x ORDER BY x.id`,
    [conversationId, after ?? 0],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    sender: r.sender,
    body: r.body,
    createdAt: (r.created_at as Date).toISOString(),
    ...(forAdmin && r.sender === 'support' ? { staffName: r.staff_name ?? 'Admin' } : {}),
  }));
}

async function insertMessage(conn: PoolConnection, conversationId: number, sender: SupportMessage['sender'], senderId: number | null, body: string) {
  await conn.execute<ResultSetHeader>('INSERT INTO support_messages (conversation_id, sender, sender_id, body) VALUES (?, ?, ?, ?)', [
    conversationId, sender, senderId, body,
  ]);
}

// ---------------------------------------------------------------- customers (any signed-in user)

export async function listMine(userId: number): Promise<SupportConversation[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT c.*, ${LAST_MESSAGE_SQL} AS last_message FROM support_conversations c
      WHERE c.user_id = ? ORDER BY c.status = 'closed', c.last_message_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map((r) => toConversation(r, Number(r.user_unread)));
}

export async function unreadForUser(userId: number): Promise<number> {
  const [[row]] = await pool.query<RowDataPacket[]>('SELECT COALESCE(SUM(user_unread), 0) AS n FROM support_conversations WHERE user_id = ?', [userId]);
  return Number(row.n);
}

export async function start(userId: number, body: StartBody): Promise<{ id: number }> {
  assertSafeText(body.message);
  return withTransaction(async (conn) => {
    await assertCanChat(conn, userId);
    await assertOpenLimit(conn, userId);
    await assertMessageRate(conn, userId);
    const [res] = await conn.execute<ResultSetHeader>(
      "INSERT INTO support_conversations (user_id, topic, last_sender, last_message_at, support_unread) VALUES (?, ?, 'user', UTC_TIMESTAMP(), 1)",
      [userId, body.topic],
    );
    await insertMessage(conn, res.insertId, 'user', userId, body.message);
    return { id: res.insertId };
  });
}

async function ownConversation(userId: number, id: number): Promise<RowDataPacket> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT c.*, ${LAST_MESSAGE_SQL} AS last_message FROM support_conversations c WHERE c.id = ? AND c.user_id = ?`,
    [id, userId],
  );
  // Someone else's chat looks exactly like a missing one.
  if (!rows[0]) throw new HttpError(404, 'Chat not found', 'chat_not_found');
  return rows[0];
}

/** Opens a chat: marks the team's replies as read and returns the messages (only newer ones with ?after). */
export async function getMine(userId: number, id: number, after?: number): Promise<{ conversation: SupportConversation; messages: SupportMessage[] }> {
  const row = await ownConversation(userId, id);
  if (Number(row.user_unread) > 0) await pool.execute('UPDATE support_conversations SET user_unread = 0 WHERE id = ?', [id]);
  return { conversation: toConversation(row, 0), messages: await messagesOf(id, after, false) };
}

/** A customer message. Writing in a closed chat reopens it. */
export async function sendAsUser(userId: number, id: number, text: string): Promise<{ ok: true }> {
  assertSafeText(text);
  await withTransaction(async (conn) => {
    await assertCanChat(conn, userId);
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM support_conversations WHERE id = ? AND user_id = ? FOR UPDATE', [id, userId]);
    if (!rows[0]) throw new HttpError(404, 'Chat not found', 'chat_not_found');
    if (rows[0].status === 'closed') {
      await assertOpenLimit(conn, userId);
      await insertMessage(conn, id, 'system', null, 'Chat reopened');
    }
    await assertMessageRate(conn, userId);
    await insertMessage(conn, id, 'user', userId, text);
    await conn.execute(
      `UPDATE support_conversations SET status = 'open', closed_at = NULL, last_sender = 'user', last_message_at = UTC_TIMESTAMP(),
              support_unread = support_unread + 1 WHERE id = ?`,
      [id],
    );
  });
  return { ok: true };
}

// ---------------------------------------------------------------- support team

const ADMIN_SELECT = `
  SELECT c.*, ${LAST_MESSAGE_SQL} AS last_message,
         u.name AS user_name, u.role AS user_role, RIGHT(u.phone, 4) AS phone_last4, u.created_at AS user_joined,
         (SELECT t.id FROM talent_profiles t WHERE t.user_id = u.id LIMIT 1) AS talent_id,
         a.name AS assigned_name
    FROM support_conversations c
    JOIN users u ON u.id = c.user_id
    LEFT JOIN users a ON a.id = c.assigned_admin_id`;

function toAdmin(r: RowDataPacket): AdminSupportConversation {
  return {
    ...toConversation(r, Number(r.support_unread)),
    user: {
      id: Number(r.user_id),
      name: r.user_name ?? null,
      role: r.user_role,
      phoneLast4: r.phone_last4,
      talentId: r.talent_id ? Number(r.talent_id) : null,
      joinedAt: (r.user_joined as Date).toISOString(),
    },
    assignedTo: r.assigned_admin_id ? { id: Number(r.assigned_admin_id), name: r.assigned_name ?? null } : null,
    waitingForUs: r.status === 'open' && r.last_sender === 'user',
    isNew: r.status === 'open' && !r.support_replied,
  };
}

const FILTER_SQL: Record<SupportFilter, string> = {
  waiting: "c.status = 'open' AND c.last_sender = 'user'",
  new: "c.status = 'open' AND c.support_replied = 0",
  waiting_customer: "c.status = 'open' AND c.last_sender = 'support'",
  mine: "c.status = 'open' AND c.assigned_admin_id = ?",
  closed: "c.status = 'closed'",
  all: '1 = 1',
};

export async function adminList(adminId: number, filter: SupportFilter): Promise<AdminSupportConversation[]> {
  // Oldest waiting chat first, so nobody waits longest; closed chats newest first.
  const order = filter === 'closed' || filter === 'all' ? 'c.last_message_at DESC' : 'c.last_message_at ASC';
  const [rows] = await pool.query<RowDataPacket[]>(
    `${ADMIN_SELECT} WHERE ${FILTER_SQL[filter]} ORDER BY ${order} LIMIT 200`,
    filter === 'mine' ? [adminId] : [],
  );
  return rows.map(toAdmin);
}

async function adminRow(id: number): Promise<RowDataPacket> {
  const [rows] = await pool.query<RowDataPacket[]>(`${ADMIN_SELECT} WHERE c.id = ?`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Chat not found', 'chat_not_found');
  return rows[0];
}

export async function adminGet(id: number, after?: number): Promise<{ conversation: AdminSupportConversation; messages: SupportMessage[] }> {
  const row = await adminRow(id);
  if (Number(row.support_unread) > 0) await pool.execute('UPDATE support_conversations SET support_unread = 0 WHERE id = ?', [id]);
  return { conversation: { ...toAdmin(row), unread: 0 }, messages: await messagesOf(id, after, true) };
}

async function lockConversation(conn: PoolConnection, id: number): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM support_conversations WHERE id = ? FOR UPDATE', [id]);
  if (!rows[0]) throw new HttpError(404, 'Chat not found', 'chat_not_found');
  return rows[0];
}

/** A team reply. The first reply also assigns the chat to that admin; replying to a closed chat reopens it. */
export async function adminReply(adminId: number, id: number, text: string): Promise<{ ok: true }> {
  assertSafeText(text);
  await withTransaction(async (conn) => {
    const c = await lockConversation(conn, id);
    if (c.status === 'closed') {
      await insertMessage(conn, id, 'system', null, 'Chat reopened by our team');
      await audit(conn, adminId, 'support_reopen', 'support_conversation', id);
    }
    await insertMessage(conn, id, 'support', adminId, text);
    await conn.execute(
      `UPDATE support_conversations SET status = 'open', closed_at = NULL, last_sender = 'support', last_message_at = UTC_TIMESTAMP(),
              user_unread = user_unread + 1, support_unread = 0, support_replied = 1,
              assigned_admin_id = COALESCE(assigned_admin_id, ?) WHERE id = ?`,
      [adminId, id],
    );
    await notifyReply(conn, Number(c.user_id), id);
  });
  return { ok: true };
}

/** One bell item per chat until it is read, however many replies arrive. */
async function notifyReply(conn: PoolConnection, userId: number, conversationId: number): Promise<void> {
  await notify(conn, userId, {
    kind: 'support_reply',
    title: 'New message from Elite Spaces support',
    body: 'Our team has written to you. Open the chat to read and reply.',
    link: `/me/support/${conversationId}`,
  }, { collapse: true });
}

/**
 * Our team starts a chat with a user (for example "Message owner" in Admin → Owners).
 * The chat is assigned to that admin, shows in the user's Help & support and rings their bell.
 */
export async function adminStart(adminId: number, body: AdminStartBody): Promise<{ id: number }> {
  assertSafeText(body.message);
  return withTransaction(async (conn) => {
    const [users] = await conn.query<RowDataPacket[]>(
      'SELECT id, role, is_active, deleted_at, deletion_requested_at FROM users WHERE id = ? FOR UPDATE',
      [body.userId],
    );
    const u = users[0];
    if (!u || !u.is_active || u.deleted_at || u.deletion_requested_at) throw new HttpError(404, 'User not found', 'user_not_found');
    if (u.role === 'admin') throw new HttpError(400, 'Use your team channels to reach other admins.', 'user_is_admin');
    const [res] = await conn.execute<ResultSetHeader>(
      `INSERT INTO support_conversations (user_id, topic, started_by, last_sender, last_message_at, user_unread, support_replied, assigned_admin_id)
       VALUES (?, ?, 'support', 'support', UTC_TIMESTAMP(), 1, 1, ?)`,
      [body.userId, body.topic, adminId],
    );
    await insertMessage(conn, res.insertId, 'support', adminId, body.message);
    await audit(conn, adminId, 'support_start', 'support_conversation', res.insertId, { user_id: body.userId });
    await notifyReply(conn, body.userId, res.insertId);
    return { id: res.insertId };
  });
}

export async function adminAssign(adminId: number, id: number): Promise<AdminSupportConversation> {
  await withTransaction(async (conn) => {
    const c = await lockConversation(conn, id);
    if (Number(c.assigned_admin_id) === adminId) return;
    await conn.execute('UPDATE support_conversations SET assigned_admin_id = ? WHERE id = ?', [adminId, id]);
    await audit(conn, adminId, 'support_assign', 'support_conversation', id, { from: c.assigned_admin_id ?? null });
  });
  return toAdmin(await adminRow(id));
}

export async function adminClose(adminId: number, id: number): Promise<AdminSupportConversation> {
  await withTransaction(async (conn) => {
    const c = await lockConversation(conn, id);
    if (c.status === 'closed') throw new HttpError(409, 'This chat is already closed.', 'chat_closed');
    await insertMessage(conn, id, 'system', null, 'Chat closed by our team. Write here any time to reopen it.');
    await conn.execute(
      "UPDATE support_conversations SET status = 'closed', closed_at = UTC_TIMESTAMP(), support_unread = 0, user_unread = user_unread + 1 WHERE id = ?",
      [id],
    );
    await audit(conn, adminId, 'support_close', 'support_conversation', id);
  });
  return toAdmin(await adminRow(id));
}

/** The team reopens a closed chat (the customer sees "Chat reopened by our team"). Audited. */
export async function adminReopen(adminId: number, id: number): Promise<AdminSupportConversation> {
  await withTransaction(async (conn) => {
    const c = await lockConversation(conn, id);
    if (c.status === 'open') throw new HttpError(409, 'This chat is already open.', 'chat_open');
    await insertMessage(conn, id, 'system', null, 'Chat reopened by our team');
    await conn.execute(
      `UPDATE support_conversations SET status = 'open', closed_at = NULL, user_unread = user_unread + 1,
              assigned_admin_id = COALESCE(assigned_admin_id, ?) WHERE id = ?`,
      [adminId, id],
    );
    await audit(conn, adminId, 'support_reopen', 'support_conversation', id);
  });
  return toAdmin(await adminRow(id));
}

export async function counts(): Promise<{ supportWaiting: number; supportNew: number }> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(last_sender = 'user'), 0) AS waiting_n, COALESCE(SUM(support_replied = 0), 0) AS new_n
       FROM support_conversations WHERE status = 'open'`,
  );
  return { supportWaiting: Number(row.waiting_n), supportNew: Number(row.new_n) };
}
