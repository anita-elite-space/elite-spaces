// Role management: one permission per screen, roles (built-in and custom) and extra screens per person.
// What a staff member may do = their roles' screens + their extras, checked on every request.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createUser, get, post, randomPhone, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let superAdmin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  superAdmin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

/** A sign-in token for a staff member created through the API. */
async function authFor(id: number) {
  const { env } = await import('../src/config/env');
  const jwt = (await import('jsonwebtoken')).default;
  return { authorization: `Bearer ${jwt.sign({ id, role: 'admin' }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: 900 })}` };
}

async function roleId(name: string): Promise<number> {
  const roles = (await get(ctx, '/api/admin/roles', superAdmin.auth)).body.items as { id: number; name: string }[];
  return roles.find((r) => r.name === name)!.id;
}

describe('role management', () => {
  test('built-in roles exist; only super admins manage roles and staff', async () => {
    const res = await get(ctx, '/api/admin/roles', superAdmin.auth);
    assert.equal(res.status, 200);
    const names = res.body.items.map((r: { name: string }) => r.name);
    for (const n of ['Super admin', 'BG team', 'Final approver', 'Space manager', 'Payments team', 'Customer care', 'Safety team', 'Talent team']) {
      assert.ok(names.includes(n), n);
    }
    const sup = res.body.items.find((r: { name: string }) => r.name === 'Super admin');
    assert.equal(sup.locked, true);
    assert.equal(sup.permissions.length, 19, 'every screen');
    const bg = await createUser(ctx, 'admin', ['properties.verify']);
    assert.equal((await get(ctx, '/api/admin/roles', bg.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/admins', bg.auth)).status, 403);
  });

  test('a BG team member opens only BG screens; an extra screen adds exactly that screen', async () => {
    const created = await post(ctx, '/api/admin/admins', { phone: randomPhone(), name: 'Role Tester', roleIds: [await roleId('BG team')] }, superAdmin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.deepEqual(created.body.roles.map((r: { name: string }) => r.name), ['BG team']);
    assert.deepEqual(created.body.permissions, ['properties.verify']);
    const auth = await authFor(created.body.id);
    assert.equal((await get(ctx, '/api/admin/properties', auth)).status, 200);
    assert.equal((await get(ctx, '/api/admin/bookings', auth)).status, 403);

    // One permission per screen: Bookings without Payouts.
    const more = await send(ctx, 'PUT', `/api/admin/admins/${created.body.id}/access`, { roleIds: [await roleId('BG team')], permissions: ['bookings.manage'] }, superAdmin.auth);
    assert.equal(more.status, 200, JSON.stringify(more.body));
    assert.deepEqual(more.body.extraPermissions, ['bookings.manage']);
    assert.equal((await get(ctx, '/api/admin/bookings', auth)).status, 200);
    assert.equal((await get(ctx, '/api/admin/payouts', auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/damage', auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/disputes', auth)).status, 403);

    const [[logged]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'admin_access' AND entity_id = ?", [created.body.id])) as any;
    assert.equal(Number(logged.n), 1);
  });

  test('custom roles: create, rename, change screens, delete; built-in roles are protected', async () => {
    const role = await post(ctx, '/api/admin/roles', { name: 'Payouts desk', description: 'Weekly payouts only', permissions: ['payouts.manage'] }, superAdmin.auth);
    assert.equal(role.status, 201, JSON.stringify(role.body));
    assert.equal((await post(ctx, '/api/admin/roles', { name: 'Payouts desk', permissions: ['payouts.manage'] }, superAdmin.auth)).body.error, 'role_name_taken');
    assert.equal((await post(ctx, '/api/admin/roles', { name: 'Empty role', permissions: [] }, superAdmin.auth)).status, 400);

    const staff = await post(ctx, '/api/admin/admins', { phone: randomPhone(), roleIds: [role.body.id] }, superAdmin.auth);
    const auth = await authFor(staff.body.id);
    assert.equal((await get(ctx, '/api/admin/payouts', auth)).status, 200);

    // Changing the role changes what its people can open, at once.
    const changed = await send(ctx, 'PATCH', `/api/admin/roles/${role.body.id}`, { name: 'Money desk', permissions: ['payouts.manage', 'bookings.manage'] }, superAdmin.auth);
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.name, 'Money desk');
    assert.equal(changed.body.memberCount, 1);
    assert.equal((await get(ctx, '/api/admin/bookings', auth)).status, 200);

    const bgId = await roleId('BG team');
    assert.equal((await send(ctx, 'PATCH', `/api/admin/roles/${bgId}`, { name: 'Renamed' }, superAdmin.auth)).body.error, 'role_builtin');
    assert.equal((await send(ctx, 'PATCH', `/api/admin/roles/${bgId}`, { permissions: ['properties.verify', 'reviews.manage'] }, superAdmin.auth)).status, 200, 'built-in screens can change');
    await send(ctx, 'PATCH', `/api/admin/roles/${bgId}`, { permissions: ['properties.verify'] }, superAdmin.auth);
    const supId = await roleId('Super admin');
    assert.equal((await send(ctx, 'PATCH', `/api/admin/roles/${supId}`, { permissions: ['studios.manage'] }, superAdmin.auth)).body.error, 'role_locked');
    assert.equal((await send(ctx, 'DELETE', `/api/admin/roles/${bgId}`, undefined, superAdmin.auth)).body.error, 'role_builtin');

    // Deleting a custom role: its people lose those screens.
    assert.equal((await send(ctx, 'DELETE', `/api/admin/roles/${role.body.id}`, undefined, superAdmin.auth)).status, 204);
    assert.equal((await get(ctx, '/api/admin/payouts', auth)).status, 403);
  });

  test('staff numbers only; at least one role or screen; nobody can lock everyone out', async () => {
    const owner = await createUser(ctx, 'owner');
    const [[o]] = (await ctx.db.query('SELECT phone FROM users WHERE id = ?', [owner.id])) as any;
    assert.equal((await post(ctx, '/api/admin/admins', { phone: o.phone, roleIds: [await roleId('BG team')] }, superAdmin.auth)).body.error, 'owns_studios');
    assert.equal((await post(ctx, '/api/admin/admins', { phone: randomPhone() }, superAdmin.auth)).body.error, 'no_access');

    // The only super admin cannot take the Super admin screens away from themselves.
    const self = await send(ctx, 'PUT', `/api/admin/admins/${superAdmin.id}/access`, { roleIds: [await roleId('BG team')], permissions: [] }, superAdmin.auth);
    assert.equal(self.body.error, 'own_super_admin');
  });

  test('notifications reach people through their roles', async () => {
    const created = await post(ctx, '/api/admin/admins', { phone: randomPhone(), roleIds: [await roleId('BG team')] }, superAdmin.auth);
    const { notifyAdmins } = await import('../src/modules/notifications/service');
    const { withTransaction } = await import('../src/config/db');
    await withTransaction((conn) => notifyAdmins(conn, 'properties.verify', { kind: 'test', title: 'Role notice', body: 'For the BG team', link: '/admin/properties' }));
    const bell = await get(ctx, '/api/notifications', await authFor(created.body.id));
    assert.ok(bell.body.items.some((n: { title: string }) => n.title === 'Role notice'));
  });
});
