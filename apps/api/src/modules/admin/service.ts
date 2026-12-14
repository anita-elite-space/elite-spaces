// Business logic for admins. Keep SQL here, not in routes. Every change is written to audit_log.
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { AdminDashboard, AdminPermission, AdminSpace, AdminUser, OwnerSummary, Paginated, SpaceStatus } from '@elite/shared';
import { OWNER_TERMS_VERSION, PRICING_TERMS_VERSION, SEND_BACK_REASON_LABELS, type SendBackReason } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';
import { buildSpaceDetail, DETAIL_COLUMNS } from '../spaces/service';
import { addReviewEntry, assertComplete, assertNotClosed, createSpace, ownerRates, reviewHistory, type SpaceScope } from '../owner/service';
import { upcomingBookingCount } from '../owner/closing';
import { counts as talentCounts } from '../talent/service';
import { counts as matchCounts } from '../matches/service';
import { counts as gigCounts } from '../gigs/service';
import { counts as incidentCounts } from '../safety/service';
import { counts as supportCounts } from '../support/service';
import { notifySpace } from '../notifications/service';
import type { AdminCreateBody, AdminSpaceCreateBody, AdminSpacesQuery, CustomerPricesBody, OwnerCreateBody } from './schema';
import { isVerified as propertyVerified, ownerView as propertyOwnerView } from '../propertyVerification/service';

export const adminScope = (adminId: number): SpaceScope => ({ actorId: adminId, ownerId: null });

// ---------------------------------------------------------------- dashboard

export async function dashboard(): Promise<AdminDashboard> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM spaces WHERE status = 'draft') AS draft,
       (SELECT COUNT(*) FROM spaces WHERE status = 'pending_review') AS pending_review,
       (SELECT COUNT(*) FROM spaces WHERE status = 'bg_approved') AS bg_approved,
       (SELECT COUNT(*) FROM spaces WHERE status = 'verified') AS verified,
       (SELECT COUNT(*) FROM spaces WHERE status = 'suspended') AS suspended,
       (SELECT COUNT(*) FROM localities WHERE is_active = 1) AS areas,
       (SELECT COUNT(*) FROM users WHERE role = 'owner' AND deleted_at IS NULL) AS owners,
       (SELECT COUNT(*) FROM bookings WHERE starts_at > UTC_TIMESTAMP() AND status IN ('confirmed', 'awaiting_owner')) AS upcoming`,
  );
  const talent = await talentCounts();
  const match = await matchCounts();
  const gig = await gigCounts();
  const incidents = await incidentCounts();
  const supportChats = await supportCounts();
  return {
    ...talent,
    ...match,
    ...gig,
    ...incidents,
    ...supportChats,
    studios: {
      draft: Number(row.draft),
      pending_review: Number(row.pending_review),
      bg_approved: Number(row.bg_approved),
      verified: Number(row.verified),
      suspended: Number(row.suspended),
    },
    areas: Number(row.areas),
    owners: Number(row.owners),
    upcomingBookings: Number(row.upcoming),
  };
}

// ---------------------------------------------------------------- studios

const ADMIN_COLUMNS = `${DETAIL_COLUMNS}, u.name AS owner_name, u.phone AS owner_phone, s.bg_verified_at,
  (SELECT bg.name FROM users bg WHERE bg.id = s.bg_verified_by) AS bg_verified_name`;

async function toAdminSpace(r: RowDataPacket): Promise<AdminSpace> {
  return {
    ...(await buildSpaceDetail(r)),
    ownerRates: await ownerRates(pool, Number(r.id)),
    ownerTermsAccepted: r.owner_terms_version === OWNER_TERMS_VERSION,
    propertyVerification: await propertyOwnerView(pool, Number(r.id)),
    pricingTermsAccepted: r.pricing_terms_version === PRICING_TERMS_VERSION,
    reviewHistory: await reviewHistory(pool, Number(r.id)),
    closeRequest: r.close_requested_at
      ? { reason: r.close_reason, note: r.close_note ?? null, requestedAt: (r.close_requested_at as Date).toISOString(), approvedAt: r.close_approved_at ? (r.close_approved_at as Date).toISOString() : null }
      : null,
    upcomingBookings: await upcomingBookingCount(pool, Number(r.id)),
    status: r.status,
    accessNote: r.access_note ?? null,
    reviewNote: r.review_note,
    createdAt: (r.created_at as Date).toISOString(),
    updatedAt: (r.updated_at as Date).toISOString(),
    bgVerified: r.bg_verified_at ? { at: (r.bg_verified_at as Date).toISOString(), byName: r.bg_verified_name ?? null } : null,
    owner: { id: Number(r.owner_id), name: r.owner_name, phone: r.owner_phone },
  };
}

export async function listSpaces(q: AdminSpacesQuery): Promise<Paginated<AdminSpace>> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (q.status) {
    where.push('s.status = ?');
    params.push(q.status);
  }
  if (q.q) {
    where.push('(s.name LIKE ? OR s.locality LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)');
    const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(like, like, like, like);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${ADMIN_COLUMNS} FROM spaces s JOIN users u ON u.id = s.owner_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.updated_at DESC, s.id DESC LIMIT ? OFFSET ?`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { items: await Promise.all(rows.map(toAdminSpace)), page: q.page, pageSize: q.pageSize };
}

export async function getSpace(spaceId: number): Promise<AdminSpace> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${ADMIN_COLUMNS} FROM spaces s JOIN users u ON u.id = s.owner_id WHERE s.id = ?`,
    [spaceId],
  );
  if (!rows[0]) throw new HttpError(404, 'Space not found', 'space_not_found');
  return toAdminSpace(rows[0]);
}

/** Admin creates a draft studio for an existing owner. */
export async function createSpaceForOwner(adminId: number, body: AdminSpaceCreateBody): Promise<AdminSpace> {
  const { ownerId, ...input } = body;
  const [rows] = await pool.query<RowDataPacket[]>("SELECT 1 FROM users WHERE id = ? AND role = 'owner' AND deleted_at IS NULL", [ownerId]);
  if (!rows[0]) throw new HttpError(400, 'Choose an owner for this space', 'owner_not_found');
  const id = await createSpace(ownerId, input, adminId);
  return getSpace(id);
}

/**
 * Allowed status changes. Anything else is a 409, so for example a reviewer cannot
 * verify a draft the owner has not submitted.
 */
const TRANSITIONS = {
  // Final approval: only after the BG team sent it forward ('bg_approved'). Nothing goes live without the BG team.
  publish: { from: ['bg_approved'], to: 'verified', keepNote: false, needsComplete: true },
  verify: { from: ['bg_approved'], to: 'verified', keepNote: false, needsComplete: true },
  // Send back to the owner (draft), while with the BG team or at final approval.
  reject: { from: ['pending_review', 'bg_approved'], to: 'draft', keepNote: true, needsComplete: false },
  // Final approver asks the BG team to check again.
  return_to_bg: { from: ['bg_approved'], to: 'pending_review', keepNote: false, needsComplete: false },
  suspend: { from: ['verified'], to: 'suspended', keepNote: true, needsComplete: false },
  unsuspend: { from: ['suspended'], to: 'verified', keepNote: false, needsComplete: false },
} as const satisfies Record<string, { from: readonly SpaceStatus[]; to: SpaceStatus; keepNote: boolean; needsComplete: boolean }>;

export type SpaceAction = keyof typeof TRANSITIONS;

export async function changeStatus(adminId: number, spaceId: number, action: SpaceAction, reason?: string, reasons: SendBackReason[] = []): Promise<AdminSpace> {
  const t = TRANSITIONS[action];
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${DETAIL_COLUMNS} FROM spaces s WHERE s.id = ? FOR UPDATE`, [spaceId]);
    const space = rows[0];
    if (!space) throw new HttpError(404, 'Space not found', 'space_not_found');
    assertNotClosed(space);
    if (!(t.from as readonly string[]).includes(space.status)) {
      throw new HttpError(409, `This cannot be done while the listing is ${String(space.status).replace('_', ' ')}`, 'invalid_status');
    }
    if (t.needsComplete) await assertComplete(conn, space);
    if ((action === 'publish' || action === 'verify') && !(await propertyVerified(conn, spaceId))) {
      throw new HttpError(409, 'Verify the owner and property first (Admin → Property verification).', 'property_not_verified');
    }
    // What the owner reads: the ticked reasons, then the note.
    const summary = [...reasons.map((r) => SEND_BACK_REASON_LABELS[r]), ...(reason ? [reason] : [])].join('. ') || undefined;
    await conn.execute('UPDATE spaces SET status = ?, review_note = ? WHERE id = ?', [t.to, t.keepNote ? summary ?? null : null, spaceId]);
    if (action === 'reject' || action === 'return_to_bg') {
      await conn.execute('UPDATE spaces SET bg_verified_by = NULL, bg_verified_at = NULL WHERE id = ?', [spaceId]);
    }
    if (action === 'return_to_bg') {
      // The BG team checks it again: its documents are back in their queue.
      await conn.execute("UPDATE space_verifications SET status = 'submitted' WHERE space_id = ? AND status = 'verified'", [spaceId]);
    }
    await audit(conn, adminId, `space_${action}`, 'space', spaceId, { from: space.status, to: t.to, ...(reason ? { reason } : {}), ...(reasons.length ? { reasons } : {}) });
    const kind = { publish: 'approved', verify: 'approved', reject: 'sent_back', suspend: 'suspended', unsuspend: 'unsuspended', return_to_bg: 'returned_to_bg' } as const;
    await addReviewEntry(conn, { spaceId, authorId: adminId, role: 'admin', kind: kind[action], reasons, text: reason ?? null });
    await notifySpace(conn, spaceId, action, summary);
  });
  return getSpace(spaceId);
}

// ---------------------------------------------------------------- customer prices

/** Admin sets what customers pay per slot (replaces the list; slots left out use the base price). Audited. */
export async function replaceCustomerPrices(scope: SpaceScope, spaceId: number, { prices, depositPaise }: CustomerPricesBody): Promise<void> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM spaces WHERE id = ? FOR UPDATE', [spaceId]);
    if (!rows[0]) throw new HttpError(404, 'Space not found', 'space_not_found');
    assertNotClosed(rows[0]);
    await conn.execute('DELETE FROM space_prices WHERE space_id = ?', [spaceId]);
    if (prices.length) {
      await conn.query('INSERT INTO space_prices (space_id, slot, price_paise) VALUES ?', [prices.map((p) => [spaceId, p.slot, p.pricePaise])]);
    }
    // The base price (search, "From Rs X", and any hourly slot left empty) is the lowest hourly price set.
    const hourly = prices.filter((p) => ['morning', 'afternoon', 'evening', 'weekend'].includes(p.slot)).map((p) => p.pricePaise);
    if (hourly.length) await conn.execute('UPDATE spaces SET price_per_hour_paise = ? WHERE id = ?', [Math.min(...hourly), spaceId]);
    if (depositPaise !== undefined) await conn.execute('UPDATE spaces SET deposit_paise = ? WHERE id = ?', [depositPaise, spaceId]);
    await audit(conn, scope.actorId, 'space_prices', 'space', spaceId, { prices: Object.fromEntries(prices.map((p) => [p.slot, p.pricePaise])), ...(depositPaise !== undefined ? { depositPaise } : {}) });
  });
}

// ---------------------------------------------------------------- owners

export async function searchOwners(q?: string): Promise<OwnerSummary[]> {
  const params: unknown[] = [];
  let filter = '';
  if (q) {
    filter = 'AND (u.name LIKE ? OR u.phone LIKE ?)';
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(like, like);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.name, u.phone, COUNT(s.id) AS studio_count
       FROM users u LEFT JOIN spaces s ON s.owner_id = u.id
      WHERE u.role = 'owner' AND u.deleted_at IS NULL ${filter}
      GROUP BY u.id ORDER BY u.name IS NULL, u.name, u.id LIMIT 50`,
    params,
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.name, phone: r.phone, studioCount: Number(r.studio_count) }));
}

/**
 * Creates an owner account for a phone number, or turns an existing renter into an owner.
 * The person can then sign in with that phone and manage their studios.
 */
export async function createOwner(adminId: number, body: OwnerCreateBody): Promise<OwnerSummary> {
  const id = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, role, deleted_at FROM users WHERE phone = ? FOR UPDATE', [body.phone]);
    const existing = rows[0];
    if (existing?.deleted_at) throw new HttpError(409, 'This number belongs to a deleted account', 'account_deleted');
    if (existing?.role === 'admin') throw new HttpError(409, 'This number belongs to an admin', 'is_admin');
    if (existing?.role === 'owner') throw new HttpError(409, 'This person is already an owner', 'already_owner');
    let userId: number;
    if (existing) {
      userId = Number(existing.id);
      await conn.execute("UPDATE users SET role = 'owner', name = ? WHERE id = ?", [body.name, userId]);
    } else {
      const [res] = await conn.execute<ResultSetHeader>("INSERT INTO users (phone, name, role) VALUES (?, ?, 'owner')", [body.phone, body.name]);
      userId = res.insertId;
    }
    await audit(conn, adminId, 'owner_create', 'user', userId, { previous_role: existing?.role ?? null });
    return userId;
  });
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id, name, phone FROM users WHERE id = ?', [id]);
  return { id, name: rows[0].name, phone: rows[0].phone, studioCount: 0 };
}

// ---------------------------------------------------------------- admins and permissions

export async function listAdmins(): Promise<AdminUser[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.name, u.phone, GROUP_CONCAT(p.permission ORDER BY p.permission) AS perms
       FROM users u LEFT JOIN admin_permissions p ON p.user_id = u.id
      WHERE u.role = 'admin' AND u.deleted_at IS NULL
      GROUP BY u.id ORDER BY u.name IS NULL, u.name, u.id`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    phone: r.phone,
    permissions: r.perms ? (String(r.perms).split(',') as AdminPermission[]) : [],
  }));
}

async function getAdmin(userId: number): Promise<AdminUser> {
  const admin = (await listAdmins()).find((a) => a.id === userId);
  if (!admin) throw new HttpError(404, 'Admin not found', 'admin_not_found');
  return admin;
}

/** There must always be at least one admin who can manage admins. */
async function assertAnotherSuperAdmin(conn: import('mysql2/promise').PoolConnection, excludingUserId: number) {
  const [[row]] = await conn.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM admin_permissions p JOIN users u ON u.id = p.user_id
      WHERE p.permission = 'admins.manage' AND u.role = 'admin' AND u.deleted_at IS NULL AND p.user_id <> ?`,
    [excludingUserId],
  );
  if (Number(row.n) === 0) throw new HttpError(409, 'At least one admin must be able to manage admins', 'last_super_admin');
}

/** Makes a person an admin with the given permissions (creating the account for the phone if needed). */
export async function createAdmin(actorId: number, body: AdminCreateBody): Promise<AdminUser> {
  const userId = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, role, deleted_at FROM users WHERE phone = ? FOR UPDATE', [body.phone]);
    const existing = rows[0];
    if (existing?.deleted_at) throw new HttpError(409, 'This number belongs to a deleted account', 'account_deleted');
    if (existing?.role === 'admin') throw new HttpError(409, 'This person is already an admin', 'already_admin');
    let id: number;
    if (existing) {
      id = Number(existing.id);
      const [[owns]] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM spaces WHERE owner_id = ?', [id]);
      if (Number(owns.n) > 0) throw new HttpError(409, 'This person owns spaces. Use a different number for their admin account.', 'owns_studios');
      await conn.execute("UPDATE users SET role = 'admin', name = COALESCE(?, name) WHERE id = ?", [body.name ?? null, id]);
    } else {
      const [res] = await conn.execute<ResultSetHeader>("INSERT INTO users (phone, name, role) VALUES (?, ?, 'admin')", [body.phone, body.name ?? null]);
      id = res.insertId;
    }
    if (body.permissions.length) {
      await conn.query('INSERT INTO admin_permissions (user_id, permission, granted_by) VALUES ?', [body.permissions.map((p) => [id, p, actorId])]);
    }
    await audit(conn, actorId, 'admin_create', 'user', id, { permissions: body.permissions, previous_role: existing?.role ?? null });
    return id;
  });
  return getAdmin(userId);
}

export async function setPermissions(actorId: number, userId: number, permissions: AdminPermission[]): Promise<AdminUser> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM users WHERE id = ? AND role = 'admin' AND deleted_at IS NULL FOR UPDATE", [userId]);
    if (!rows[0]) throw new HttpError(404, 'Admin not found', 'admin_not_found');
    if (!permissions.includes('admins.manage')) {
      if (userId === actorId) throw new HttpError(409, 'You cannot remove your own permission to manage admins', 'own_super_admin');
      await assertAnotherSuperAdmin(conn, userId);
    }
    await conn.execute('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
    if (permissions.length) {
      await conn.query('INSERT INTO admin_permissions (user_id, permission, granted_by) VALUES ?', [permissions.map((p) => [userId, p, actorId])]);
    }
    await audit(conn, actorId, 'admin_permissions', 'user', userId, { permissions });
  });
  return getAdmin(userId);
}

/** Removes admin access. The account stays as a normal user. */
export async function removeAdmin(actorId: number, userId: number): Promise<void> {
  await withTransaction(async (conn) => {
    if (userId === actorId) throw new HttpError(409, 'You cannot remove your own admin access', 'remove_self');
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM users WHERE id = ? AND role = 'admin' AND deleted_at IS NULL FOR UPDATE", [userId]);
    if (!rows[0]) throw new HttpError(404, 'Admin not found', 'admin_not_found');
    await assertAnotherSuperAdmin(conn, userId);
    await conn.execute('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
    await conn.execute("UPDATE users SET role = 'renter' WHERE id = ?", [userId]);
    // End their sessions so the old admin token cannot be refreshed.
    await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
    await audit(conn, actorId, 'admin_remove', 'user', userId);
  });
}
