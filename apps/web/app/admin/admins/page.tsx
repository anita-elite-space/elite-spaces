import { ADMIN_PERMISSIONS, type AdminUser } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { createAdminAction, removeAdminAction, setPermissionsAction } from '@/lib/admin-actions';
import { api, getMe } from '@/lib/api';
import { PERMISSION_LABELS, requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Admins' };

function PermissionBoxes({ selected, idPrefix }: { selected: string[]; idPrefix: string }) {
  return (
    <div className="perm-grid">
      {ADMIN_PERMISSIONS.map((p) => (
        <label key={p} className="check" htmlFor={`${idPrefix}-${p}`}>
          <input id={`${idPrefix}-${p}`} type="checkbox" name="permissions" value={p} defaultChecked={selected.includes(p)} />
          <span>
            {PERMISSION_LABELS[p].title}
            <span className="faint perm-help">{PERMISSION_LABELS[p].help}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export default async function AdminsPage({ searchParams }: { searchParams: Promise<FlashMessage> }) {
  await requirePagePermission('/admin/admins', 'admins.manage');
  const flash = await searchParams;
  const [{ items }, me] = await Promise.all([api<{ items: AdminUser[] }>('/api/admin/admins'), getMe()]);

  return (
    <div className="stack">
      <h1 className="admin-title">Admins and permissions</h1>
      <p className="muted" style={{ margin: 0 }}>Each admin only sees the menu items their permissions allow. Changes apply immediately.</p>
      <Flash {...flash} />

      <form action={createAdminAction} className="card stack">
        <h2 style={{ margin: 0 }}>Add an admin</h2>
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
        <PermissionBoxes selected={['studios.review']} idPrefix="new" />
        <div><button className="btn" type="submit">+ Add admin</button></div>
      </form>

      {items.map((a) => {
        const isMe = a.id === me?.id;
        return (
          <section key={a.id} className="card stack">
            <div className="row">
              <h2 style={{ margin: 0 }}>{a.name ?? 'No name'}</h2>
              <span className="faint">{a.phone}</span>
              {isMe && <span className="badge">You</span>}
              <div className="spacer" />
              {!isMe && (
                <form action={removeAdminAction}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn btn-danger btn-small" type="submit">Remove admin access</button>
                </form>
              )}
            </div>
            <form action={setPermissionsAction} className="stack">
              <input type="hidden" name="id" value={a.id} />
              <PermissionBoxes selected={a.permissions} idPrefix={`a${a.id}`} />
              <div><button className="btn btn-ghost" type="submit">Save permissions</button></div>
            </form>
          </section>
        );
      })}
    </div>
  );
}
