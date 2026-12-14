// Role management (super admins): People and Roles as tables. Each row has Edit (its own page); adding a person or
// creating a role opens a panel above the table. Each staff member sees only the screens their roles and extras allow.
import Link from 'next/link';
import type { AdminRole, AdminUser } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { RoleBoxes, ScreenBoxes, screenTitles } from '@/components/admin/AccessBoxes';
import { createAdminAction, createRoleAction, deleteRoleAction, removeAdminAction } from '@/lib/admin-actions';
import { api, getMe } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Role management' };

export default async function RoleManagementPage({ searchParams }: { searchParams: Promise<FlashMessage & { tab?: string }> }) {
  await requirePagePermission('/admin/admins', 'admins.manage');
  const sp = await searchParams;
  const tab = sp.tab === 'roles' ? 'roles' : 'people';
  const [{ items: people }, { items: roles }, me] = await Promise.all([
    api<{ items: AdminUser[] }>('/api/admin/admins'),
    api<{ items: AdminRole[] }>('/api/admin/roles'),
    getMe(),
  ]);

  return (
    <div className="stack">
      <h1 className="admin-title">Role management</h1>
      <p className="muted" style={{ margin: 0 }}>
        Give staff one or more <strong>roles</strong> (for example BG team), and extra <strong>screens</strong> if they need
        more. Each person sees only the screens they may use. Changes apply at once and are recorded in the audit log.
      </p>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="tabs" aria-label="Role management" style={{ alignSelf: 'flex-start' }}>
        <Link href="/admin/admins" className={`tab ${tab === 'people' ? 'on' : ''}`}>People ({people.length})</Link>
        <Link href="/admin/admins?tab=roles" className={`tab ${tab === 'roles' ? 'on' : ''}`}>Roles ({roles.length})</Link>
      </nav>

      {tab === 'people' ? (
        <>
          <details className="card add-panel">
            <summary className="btn btn-small">+ Add staff member</summary>
            <form action={createAdminAction} className="stack" style={{ marginTop: 14 }}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="admin-name">Name</label>
                  <input id="admin-name" name="name" minLength={2} maxLength={120} placeholder="Full name" />
                </div>
                <div className="field">
                  <label htmlFor="admin-phone">Mobile number</label>
                  <input id="admin-phone" name="phone" required inputMode="tel" placeholder="98765 43210" />
                </div>
              </div>
              <span className="hours-quick-label">Roles</span>
              <RoleBoxes roles={roles} selected={[]} idPrefix="new" />
              <details>
                <summary className="linklike">Extra screens (optional)</summary>
                <div style={{ marginTop: 10 }}><ScreenBoxes selected={[]} idPrefix="new" /></div>
              </details>
              <span className="faint">Use a staff number: a space owner or talent account cannot be staff.</span>
              <div><button className="btn" type="submit">Add staff member</button></div>
            </form>
          </details>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Mobile</th><th>Roles</th><th>Extra screens</th><th>Can open</th><th></th></tr>
              </thead>
              <tbody>
                {people.map((a) => {
                  const isMe = a.id === me?.id;
                  return (
                    <tr key={a.id}>
                      <td><strong>{a.name ?? 'No name'}</strong>{isMe && <span className="badge" style={{ marginLeft: 6 }}>You</span>}</td>
                      <td className="nowrap">{a.phone}</td>
                      <td>
                        {a.roles.length ? (
                          <div className="row" style={{ gap: 4 }}>{a.roles.map((r) => <span key={r.id} className="badge badge-ok">{r.name}</span>)}</div>
                        ) : <span className="faint">None</span>}
                      </td>
                      <td>{a.extraPermissions.length ? screenTitles(a.extraPermissions) : <span className="faint">None</span>}</td>
                      <td><span className="faint" title={screenTitles(a.permissions)}>{a.permissions.length} screen{a.permissions.length === 1 ? '' : 's'}</span></td>
                      <td>
                        <div className="row table-actions">
                          <Link href={`/admin/admins/people/${a.id}`} className="btn btn-ghost btn-small">Edit</Link>
                          {!isMe && (
                            <form action={removeAdminAction}>
                              <input type="hidden" name="id" value={a.id} />
                              <button className="btn btn-danger btn-small" type="submit">Remove</button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <details className="card add-panel">
            <summary className="btn btn-small">+ Create role</summary>
            <form action={createRoleAction} className="stack" style={{ marginTop: 14 }}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="role-name">Role name</label>
                  <input id="role-name" name="name" required minLength={2} maxLength={80} placeholder="e.g. Weekend support" />
                </div>
                <div className="field">
                  <label htmlFor="role-desc">Description <span className="faint">(optional)</span></label>
                  <input id="role-desc" name="description" maxLength={255} placeholder="What this role is for" />
                </div>
              </div>
              <span className="hours-quick-label">Screens this role can open</span>
              <ScreenBoxes selected={[]} idPrefix="newrole" />
              <div><button className="btn" type="submit">Create role</button></div>
            </form>
          </details>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Role</th><th>Type</th><th>Screens</th><th>People</th><th></th></tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong>{r.description && <div className="faint">{r.description}</div>}</td>
                    <td>{r.locked ? 'Built-in (all screens)' : r.builtin ? 'Built-in' : 'Custom'}</td>
                    <td>{screenTitles(r.permissions)}</td>
                    <td>{r.memberCount}</td>
                    <td>
                      <div className="row table-actions">
                        <Link href={`/admin/admins/roles/${r.id}`} className="btn btn-ghost btn-small">Edit</Link>
                        {!r.builtin && (
                          <form action={deleteRoleAction}>
                            <input type="hidden" name="id" value={r.id} />
                            <button className="btn btn-danger btn-small" type="submit">Delete</button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
