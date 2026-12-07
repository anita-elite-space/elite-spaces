import Link from 'next/link';
import type { AdminLocality, OwnerSummary } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { createStudioAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { has, requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Add a studio' };

export default async function NewStudioPage({ searchParams }: { searchParams: Promise<FlashMessage & { ownerId?: string }> }) {
  const perms = await requirePagePermission('/admin/studios/new', 'studios.manage');
  const sp = await searchParams;
  const [{ items: owners }, { items: areas }] = await Promise.all([
    api<{ items: OwnerSummary[] }>('/api/admin/owners'),
    api<{ items: AdminLocality[] }>('/api/admin/localities'),
  ]);
  const activeAreas = areas.filter((a) => a.isActive).map((a) => a.name);

  return (
    <div className="stack">
      <Link href="/admin/studios" className="faint">← All studios</Link>
      <h1 className="admin-title">Add a studio</h1>
      <Flash {...sp} />

      {owners.length === 0 ? (
        <div className="card stack" style={{ alignItems: 'flex-start' }}>
          <p style={{ margin: 0 }}>Every studio belongs to an owner. Add the studio owner first.</p>
          {has(perms, 'owners.manage') ? (
            <Link href="/admin/owners" className="btn">Add an owner</Link>
          ) : (
            <p className="faint" style={{ margin: 0 }}>Ask an admin with the “Manage owners” permission to add one.</p>
          )}
        </div>
      ) : (
        <form action={createStudioAction} className="card stack">
          <div className="field">
            <label htmlFor="ownerId">Owner</label>
            <select id="ownerId" name="ownerId" required defaultValue={sp.ownerId ?? ''}>
              <option value="" disabled>Choose the studio owner</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.name ?? 'No name'} · {o.phone}</option>
              ))}
            </select>
            {has(perms, 'owners.manage') && (
              <p className="faint" style={{ margin: '4px 0 0' }}>Not in the list? <Link href="/admin/owners">Add a new owner</Link></p>
            )}
          </div>
          <StudioDetailsFields areas={activeAreas} />
          <div className="row">
            <button className="btn" type="submit">Create studio</button>
            <span className="faint">It is saved as a draft. You add hours and photos on the next page.</span>
          </div>
        </form>
      )}
    </div>
  );
}
