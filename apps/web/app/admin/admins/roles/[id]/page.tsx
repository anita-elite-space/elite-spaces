// Role management → edit one role (name and description for custom roles; screens for all but Super admin).
import { notFound } from 'next/navigation';
import type { AdminRole } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { Flash } from '@/components/admin/Flash';
import { ScreenBoxes } from '@/components/admin/AccessBoxes';
import { updateRoleAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Edit role' };

export default async function EditRolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  await requirePagePermission(`/admin/admins/roles/${id}`, 'admins.manage');
  const sp = await searchParams;
  const { items: roles } = await api<{ items: AdminRole[] }>('/api/admin/roles');
  const r = roles.find((x) => x.id === Number(id));
  if (!r) notFound();
  return (
    <div className="stack">
      <BackButton href="/admin/admins?tab=roles" label="Back to roles" />
      <div className="row">
        <h1 className="admin-title">{r.name}</h1>
        {r.builtin && <span className="badge">Built-in</span>}
        <span className="faint">{r.memberCount} {r.memberCount === 1 ? 'person' : 'people'}</span>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <form action={updateRoleAction} className="card stack">
        <input type="hidden" name="id" value={r.id} />
        {r.locked && <input type="hidden" name="locked" value="yes" />}
        <div className="form-grid">
          {!r.builtin && (
            <div className="field">
              <label htmlFor="rn">Role name</label>
              <input id="rn" name="name" required minLength={2} maxLength={80} defaultValue={r.name} />
            </div>
          )}
          <div className="field">
            <label htmlFor="rd">Description</label>
            <input id="rd" name="description" maxLength={255} defaultValue={r.description ?? ''} />
          </div>
        </div>
        <h2 style={{ margin: 0 }}>Screens this role can open</h2>
        {r.locked && <p className="faint" style={{ margin: 0 }}>The Super admin role always opens every screen.</p>}
        <ScreenBoxes selected={r.permissions} idPrefix={`r${r.id}`} disabled={r.locked} />
        <div><button className="btn" type="submit">Save role</button></div>
      </form>
    </div>
  );
}
