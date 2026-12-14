// Role management → edit one staff member's roles and extra screens.
import { notFound } from 'next/navigation';
import type { AdminRole, AdminUser } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { Flash } from '@/components/admin/Flash';
import { RoleBoxes, ScreenBoxes, screenTitles } from '@/components/admin/AccessBoxes';
import { setAccessAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Edit staff member' };

export default async function EditStaffPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  await requirePagePermission(`/admin/admins/people/${id}`, 'admins.manage');
  const sp = await searchParams;
  const [{ items: people }, { items: roles }] = await Promise.all([
    api<{ items: AdminUser[] }>('/api/admin/admins'),
    api<{ items: AdminRole[] }>('/api/admin/roles'),
  ]);
  const a = people.find((p) => p.id === Number(id));
  if (!a) notFound();
  return (
    <div className="stack">
      <BackButton href="/admin/admins" label="Back to role management" />
      <div className="row">
        <h1 className="admin-title">{a.name ?? 'No name'}</h1>
        <span className="faint">{a.phone}</span>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="muted" style={{ margin: 0 }}>Can open now: {a.permissions.length ? screenTitles(a.permissions) : 'nothing yet'}</p>
      <form action={setAccessAction} className="card stack">
        <input type="hidden" name="id" value={a.id} />
        <h2 style={{ margin: 0 }}>Roles</h2>
        <RoleBoxes roles={roles} selected={a.roles.map((r) => r.id)} idPrefix={`p${a.id}`} />
        <h2 style={{ margin: 0 }}>Extra screens <span className="faint" style={{ fontSize: '0.9rem', fontWeight: 500 }}>(on top of their roles)</span></h2>
        <ScreenBoxes selected={a.extraPermissions} idPrefix={`p${a.id}`} />
        <div><button className="btn" type="submit">Save roles and screens</button></div>
      </form>
    </div>
  );
}
