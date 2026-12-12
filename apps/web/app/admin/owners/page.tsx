import Link from 'next/link';
import type { OwnerSummary } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { createOwnerAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { has, requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Owners' };

export default async function OwnersPage({ searchParams }: { searchParams: Promise<FlashMessage & { q?: string }> }) {
  const perms = await requirePagePermission('/admin/owners', 'owners.manage', 'studios.manage');
  const sp = await searchParams;
  const q = sp.q?.slice(0, 100) ?? '';
  const { items } = await api<{ items: OwnerSummary[] }>(`/api/admin/owners${q ? `?q=${encodeURIComponent(q)}` : ''}`);

  return (
    <div className="stack">
      <h1 className="admin-title">Space owners</h1>
      <Flash ok={sp.ok} error={sp.error} />

      {has(perms, 'owners.manage') && (
        <form action={createOwnerAction} className="card filter-bar">
          <div className="field">
            <label htmlFor="owner-name">Owner name</label>
            <input id="owner-name" name="name" required minLength={2} maxLength={120} placeholder="Full name" />
          </div>
          <div className="field">
            <label htmlFor="owner-phone">Mobile number</label>
            <input id="owner-phone" name="phone" required inputMode="tel" placeholder="98765 43210" />
          </div>
          <button className="btn" type="submit">+ Add owner</button>
        </form>
      )}

      <form className="filter-bar" method="get">
        <div className="field">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={q} placeholder="Name or phone" />
        </div>
        <button className="btn btn-ghost" type="submit">Search</button>
      </form>

      {items.length === 0 ? (
        <div className="card muted">No owners found.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Phone</th><th>Spaces</th><th /></tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id}>
                  <td>{o.name ?? '—'}</td>
                  <td>{o.phone}</td>
                  <td>{o.studioCount}</td>
                  <td>
                    {has(perms, 'admins.manage') && (
                      <Link href={`/admin/audit?actorId=${o.id}`} className="btn btn-ghost btn-small">View activity</Link>
                    )}{' '}
                    {has(perms, 'support.manage') && (
                      <Link href={`/admin/support/new?userId=${o.id}&name=${encodeURIComponent(o.name ?? '')}`} className="btn btn-ghost btn-small">Message</Link>
                    )}{' '}
                    {has(perms, 'studios.manage') && (
                      <Link href={`/admin/studios/new?ownerId=${o.id}`} className="btn btn-ghost btn-small">+ Add space</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
