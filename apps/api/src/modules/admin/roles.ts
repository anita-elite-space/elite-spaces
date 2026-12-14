// Role management (super admins: admins.manage). One permission per admin screen; roles are named bundles of
// screen permissions; each person has roles plus optional extra permissions. What they may do = roles + extras
// (database view admin_effective_permissions, read by every permission check). Every change is audited.
// Staff numbers only: a space owner or talent account cannot be made staff. There is always a super admin.
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { AdminPermission, AdminRole, AdminUser } from '@elite/shared';
import { pool, withTransaction } from '../../config/db';
import { HttpError } from '../../middleware/error';
import { audit } from '../../utils/audit';

type Db = PoolConnection | typeof pool;
const SUPER = 'super_admin';
const csv = (v: unknown) => (v ? String(v).split(',') : []);

// ---------------------------------------------------------------- roles

export async function listRoles(db: Db = pool): Promise<AdminRole[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.id, r.name, r.description, r.builtin_key,
            (SELECT GROUP_CONCAT(rp.permission ORDER BY rp.permission) FROM admin_role_permissions rp WHERE rp.role_id = r.id) AS perms,
            (SELECT COUNT(*) FROM admin_user_roles ur JOIN users u ON u.id = ur.user_id
              WHERE ur.role_id = r.id AND u.role = 'admin' AND u.deleted_at IS NULL) AS members
       FROM admin_roles r ORDER BY r.builtin_key IS NULL, r.id`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    description: r.description ?? null,
    builtin: r.builtin_key !== null,
    locked: r.builtin_key === SUPER,
    permissions: csv(r.perms) as AdminPermission[],
    memberCount: Number(r.members),
  }));
}

async function lockRole(conn: PoolConnection, roleId: number): Promise<RowDataPacket> {
  const [[r]] = await conn.query<RowDataPacket[]>('SELECT id, name, builtin_key FROM admin_roles WHERE id = ? FOR UPDATE', [roleId]);
  if (!r) throw new HttpError(404, 'Role not found', 'role_not_found');
  return r;
}

async function setRolePermissions(conn: PoolConnection, roleId: number, permissions: AdminPermission[]) {
  await conn.execute('DELETE FROM admin_role_permissions WHERE role_id = ?', [roleId]);
  if (permissions.length) await conn.query('INSERT INTO admin_role_permissions (role_id, permission) VALUES ?', [permissions.map((p) => [roleId, p])]);
}

function nameTaken(err: unknown): never {
  if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw new HttpError(409, 'A role with this name already exists', 'role_name_taken');
  throw err;
}

export async function createRole(actorId: number, body: { name: string; description?: string | null; permissions: AdminPermission[] }): Promise<AdminRole> {
  const id = await withTransaction(async (conn) => {
    let res: ResultSetHeader;
    try {
      [res] = await conn.execute<ResultSetHeader>('INSERT INTO admin_roles (name, description) VALUES (?, ?)', [body.name, body.description ?? null]);
    } catch (err) {
      nameTaken(err);
    }
    await setRolePermissions(conn, res.insertId, body.permissions);
    await audit(conn, actorId, 'admin_role_create', 'admin_role', res.insertId, { name: body.name, permissions: body.permissions });
    return res.insertId;
  });
  return (await listRoles()).find((r) => r.id === id)!;
}

/** Built-in roles keep their name; the Super admin role always has every permission. */
export async function updateRole(
  actorId: number,
  roleId: number,
  body: { name?: string; description?: string | null; permissions?: AdminPermission[] },
): Promise<AdminRole> {
  await withTransaction(async (conn) => {
    const r = await lockRole(conn, roleId);
    if (r.builtin_key === SUPER && body.permissions) throw new HttpError(409, 'The Super admin role always has every permission', 'role_locked');
    if (r.builtin_key && body.name !== undefined && body.name !== r.name) throw new HttpError(409, 'Built-in roles keep their name', 'role_builtin');
    try {
      if (body.name !== undefined || body.description !== undefined) {
        await conn.execute('UPDATE admin_roles SET name = COALESCE(?, name), description = ? WHERE id = ?', [
          body.name ?? null, body.description === undefined ? null : body.description, roleId,
        ]);
      }
    } catch (err) {
      nameTaken(err);
    }
    if (body.permissions) await setRolePermissions(conn, roleId, body.permissions);
    await assertSuperAdminRemains(conn, actorId);
    await audit(conn, actorId, 'admin_role_update', 'admin_role', roleId, { ...body });
  });
  return (await listRoles()).find((r) => r.id === roleId)!;
}

/** Custom roles only. People who had it simply lose it (their other roles and extras stay). */
export async function deleteRole(actorId: number, roleId: number): Promise<void> {
  await withTransaction(async (conn) => {
    const r = await lockRole(conn, roleId);
    if (r.builtin_key) throw new HttpError(409, 'Built-in roles cannot be deleted', 'role_builtin');
    await conn.execute('DELETE FROM admin_roles WHERE id = ?', [roleId]);
    await assertSuperAdminRemains(conn, actorId);
    await audit(conn, actorId, 'admin_role_delete', 'admin_role', roleId, { name: r.name });
  });
}

// ---------------------------------------------------------------- people

export async function listAdmins(db: Db = pool): Promise<AdminUser[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.id, u.name, u.phone,
            (SELECT GROUP_CONCAT(CONCAT(r.id, ':', r.name) ORDER BY r.id SEPARATOR '\\n') FROM admin_user_roles ur JOIN admin_roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles,
            (SELECT GROUP_CONCAT(p.permission ORDER BY p.permission) FROM admin_permissions p WHERE p.user_id = u.id) AS extras,
            (SELECT GROUP_CONCAT(e.permission ORDER BY e.permission) FROM admin_effective_permissions e WHERE e.user_id = u.id) AS perms
       FROM users u
      WHERE u.role = 'admin' AND u.deleted_at IS NULL
      ORDER BY u.name IS NULL, u.name, u.id`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    phone: r.phone,
    roles: (r.roles ? String(r.roles).split('\n') : []).map((x) => {
      const i = x.indexOf(':');
      return { id: Number(x.slice(0, i)), name: x.slice(i + 1) };
    }),
    extraPermissions: csv(r.extras) as AdminPermission[],
    permissions: csv(r.perms) as AdminPermission[],
  }));
}

async function getAdmin(userId: number): Promise<AdminUser> {
  const admin = (await listAdmins()).find((a) => a.id === userId);
  if (!admin) throw new HttpError(404, 'Admin not found', 'admin_not_found');
  return admin;
}

/**
 * After a change (inside its transaction): the person making it still manages admins (nobody locks themselves out)
 * and at least one admin can manage admins.
 */
async function assertSuperAdminRemains(conn: PoolConnection, actorId: number) {
  const [[row]] = await conn.query<RowDataPacket[]>(
    `SELECT COUNT(DISTINCT p.user_id) AS n, SUM(p.user_id = ?) AS me
       FROM admin_effective_permissions p JOIN users u ON u.id = p.user_id
      WHERE p.permission = 'admins.manage' AND u.role = 'admin' AND u.deleted_at IS NULL`,
    [actorId],
  );
  if (!Number(row.me)) throw new HttpError(409, 'You cannot remove your own permission to manage admins', 'own_super_admin');
  if (Number(row.n) === 0) throw new HttpError(409, 'At least one admin must be able to manage admins', 'last_super_admin');
}

async function checkRoleIds(conn: PoolConnection, roleIds: number[]) {
  if (!roleIds.length) return;
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM admin_roles WHERE id IN (?)', [roleIds]);
  if (rows.length !== roleIds.length) throw new HttpError(400, 'One of the roles no longer exists. Please reload the page.', 'role_not_found');
}

async function writeAccess(conn: PoolConnection, actorId: number, userId: number, roleIds: number[], extras: AdminPermission[]) {
  await checkRoleIds(conn, roleIds);
  await conn.execute('DELETE FROM admin_user_roles WHERE user_id = ?', [userId]);
  if (roleIds.length) await conn.query('INSERT INTO admin_user_roles (user_id, role_id, granted_by) VALUES ?', [roleIds.map((r) => [userId, r, actorId])]);
  await conn.execute('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
  if (extras.length) await conn.query('INSERT INTO admin_permissions (user_id, permission, granted_by) VALUES ?', [extras.map((p) => [userId, p, actorId])]);
}

/**
 * Makes a staff member: an existing customer account or a new number. Space owners and talent cannot be staff
 * (use a different number), so duties stay separate.
 */
export async function createAdmin(actorId: number, body: { phone: string; name?: string; roleIds: number[]; permissions: AdminPermission[] }): Promise<AdminUser> {
  if (!body.roleIds.length && !body.permissions.length) throw new HttpError(400, 'Choose at least one role or screen.', 'no_access');
  const userId = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id, role, deleted_at FROM users WHERE phone = ? FOR UPDATE', [body.phone]);
    const existing = rows[0];
    if (existing?.deleted_at) throw new HttpError(409, 'This number belongs to a deleted account', 'account_deleted');
    if (existing?.role === 'admin') throw new HttpError(409, 'This person is already staff. Change their roles in the list.', 'already_admin');
    let id: number;
    if (existing) {
      id = Number(existing.id);
      const [[other]] = await conn.query<RowDataPacket[]>(
        'SELECT (SELECT COUNT(*) FROM spaces WHERE owner_id = ?) AS spaces, (SELECT COUNT(*) FROM talent_profiles WHERE user_id = ?) AS talent',
        [id, id],
      );
      if (existing.role === 'owner' || Number(other.spaces) > 0) {
        throw new HttpError(409, 'This number belongs to a space owner. Use a different number for their staff account.', 'owns_studios');
      }
      if (Number(other.talent) > 0) throw new HttpError(409, 'This number belongs to a talent account. Use a different number for their staff account.', 'is_talent');
      await conn.execute("UPDATE users SET role = 'admin', name = COALESCE(?, name) WHERE id = ?", [body.name ?? null, id]);
    } else {
      const [res] = await conn.execute<ResultSetHeader>("INSERT INTO users (phone, name, role) VALUES (?, ?, 'admin')", [body.phone, body.name ?? null]);
      id = res.insertId;
    }
    await writeAccess(conn, actorId, id, body.roleIds, body.permissions);
    await audit(conn, actorId, 'admin_create', 'user', id, { roleIds: body.roleIds, permissions: body.permissions, previous_role: existing?.role ?? null });
    return id;
  });
  return getAdmin(userId);
}

/** Replaces a person's roles and extra screen permissions. */
export async function setAccess(actorId: number, userId: number, body: { roleIds: number[]; permissions: AdminPermission[] }): Promise<AdminUser> {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM users WHERE id = ? AND role = 'admin' AND deleted_at IS NULL FOR UPDATE", [userId]);
    if (!rows[0]) throw new HttpError(404, 'Admin not found', 'admin_not_found');
    await writeAccess(conn, actorId, userId, body.roleIds, body.permissions);
    await assertSuperAdminRemains(conn, actorId);
    await audit(conn, actorId, 'admin_access', 'user', userId, { roleIds: body.roleIds, permissions: body.permissions });
  });
  return getAdmin(userId);
}

/** Older clients: replaces only the extra permissions (roles stay). */
export async function setPermissions(actorId: number, userId: number, permissions: AdminPermission[]): Promise<AdminUser> {
  const current = await getAdmin(userId);
  return setAccess(actorId, userId, { roleIds: current.roles.map((r) => r.id), permissions });
}

/** Removes staff access. The account stays as a normal customer account. */
export async function removeAdmin(actorId: number, userId: number): Promise<void> {
  await withTransaction(async (conn) => {
    if (userId === actorId) throw new HttpError(409, 'You cannot remove your own admin access', 'remove_self');
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM users WHERE id = ? AND role = 'admin' AND deleted_at IS NULL FOR UPDATE", [userId]);
    if (!rows[0]) throw new HttpError(404, 'Admin not found', 'admin_not_found');
    await conn.execute('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
    await conn.execute('DELETE FROM admin_user_roles WHERE user_id = ?', [userId]);
    await conn.execute("UPDATE users SET role = 'renter' WHERE id = ?", [userId]);
    await assertSuperAdminRemains(conn, actorId);
    // End their sessions so the old admin token cannot be refreshed.
    await conn.execute('UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
    await audit(conn, actorId, 'admin_remove', 'user', userId);
  });
}
