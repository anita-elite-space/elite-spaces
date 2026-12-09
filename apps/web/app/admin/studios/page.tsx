import Link from 'next/link';
import { SPACE_STATUSES, type AdminSpace, type Paginated } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { api } from '@/lib/api';
import { has, requirePagePermission } from '@/lib/admin';
import { rupees, SPACE_STATUS_LABELS, SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';

export const metadata = { title: 'Studios' };

type Query = { status?: string; q?: string; ok?: string; error?: string };

export default async function StudiosPage({ searchParams }: { searchParams: Promise<Query> }) {
  const perms = await requirePagePermission('/admin/studios', 'studios.manage', 'studios.review');
  const sp = await searchParams;
  const status = (SPACE_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (sp.q) params.set('q', sp.q.slice(0, 100));
  const { items } = await api<Paginated<AdminSpace>>(`/api/admin/spaces?${params}`);

  return (
    <div className="stack">
      <div className="row">
        <h1 className="admin-title">Studios</h1>
        <div className="spacer" />
        {has(perms, 'studios.manage') && <Link href="/admin/studios/new" className="btn">+ Add a studio</Link>}
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <form className="filter-bar" method="get">
        <div className="field">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" placeholder="Studio, area, owner name or phone" defaultValue={sp.q ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ''}>
            <option value="">All</option>
            {SPACE_STATUSES.map((s) => <option key={s} value={s}>{SPACE_STATUS_LABELS[s]}</option>)}
          </select>
        </div>
        <button className="btn btn-ghost" type="submit">Filter</button>
      </form>

      {items.length === 0 ? (
        <div className="card muted">No studios found.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Studio</th><th>Area and city</th><th>Owner</th><th>Price / hr</th><th>Status</th></tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="studio-cell">
                      {s.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.photoUrl} alt="" className="studio-thumb" loading="lazy" />
                      ) : (
                        <span className={`studio-thumb studio-thumb-empty type-${s.spaceType}`} aria-hidden>{SPACE_TYPE_EMOJI[s.spaceType]}</span>
                      )}
                      <div>
                        <Link href={`/admin/studios/${s.id}`} className="strong-link">{s.name}</Link>
                        <div className="faint">{SPACE_TYPE_EMOJI[s.spaceType]} {SPACE_TYPE_LABELS[s.spaceType]}</div>
                      </div>
                    </div>
                  </td>
                  <td>{s.locality}<div className="faint">{s.city}</div></td>
                  <td>{s.owner.name ?? '—'}<div className="faint">{s.owner.phone}</div></td>
                  <td>{rupees(s.pricePerHourPaise)}</td>
                  <td><SpaceStatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
