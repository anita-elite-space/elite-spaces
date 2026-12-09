import { CITIES, type AdminLocality } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { createAreaAction, toggleAreaAction, updateAreaAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Areas' };

export default async function AreasPage({ searchParams }: { searchParams: Promise<FlashMessage> }) {
  await requirePagePermission('/admin/areas', 'areas.manage');
  const flash = await searchParams;
  const { items } = await api<{ items: AdminLocality[] }>('/api/admin/localities');

  return (
    <div className="stack">
      <h1 className="admin-title">Areas</h1>
      <p className="muted" style={{ margin: 0 }}>
        Areas in each city that studios can be listed in. Active areas appear in the website search. Renaming an area also renames it on its studios.
      </p>
      <Flash {...flash} />

      <form action={createAreaAction} className="card filter-bar">
        <div className="field">
          <label htmlFor="new-name">New area</label>
          <input id="new-name" name="name" required minLength={2} maxLength={120} placeholder="Andheri West" />
        </div>
        <div className="field" style={{ maxWidth: 200 }}>
          <label htmlFor="new-city">City</label>
          <select id="new-city" name="city" defaultValue="Pune">
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field" style={{ maxWidth: 140 }}>
          <label htmlFor="new-sort">Order</label>
          <input id="new-sort" name="sortOrder" type="number" min={0} max={1000} defaultValue={0} />
        </div>
        <button className="btn" type="submit">+ Add area</button>
      </form>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>City</th><th>Area</th><th>Order</th><th>Studios</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className={a.isActive ? undefined : 'row-off'}>
                <td><span className="city-pill">📍 {a.city}</span></td>
                <td colSpan={2}>
                  <form action={updateAreaAction} className="inline-form">
                    <input type="hidden" name="id" value={a.id} />
                    <input name="name" defaultValue={a.name} required minLength={2} maxLength={120} aria-label="Area name" />
                    <input name="sortOrder" type="number" min={0} max={1000} defaultValue={a.sortOrder} aria-label="Order" style={{ width: 90 }} />
                    <button className="btn btn-ghost btn-small" type="submit">Save</button>
                  </form>
                </td>
                <td>
                  {a.liveStudioCount} live <span className="faint">/ {a.studioCount} total</span>
                </td>
                <td>
                  <span className={`badge ${a.isActive ? 'badge-ok' : ''}`}>{a.isActive ? 'Active' : 'Off'}</span>
                </td>
                <td>
                  <form action={toggleAreaAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="isActive" value={String(!a.isActive)} />
                    <button className={`btn btn-small ${a.isActive ? 'btn-danger' : 'btn-ghost'}`} type="submit">
                      {a.isActive ? 'Switch off' : 'Switch on'}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
