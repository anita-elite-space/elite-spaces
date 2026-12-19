import { CITIES, type AdminLocality } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { addAreaPincodeAction, createAreaAction, removeAreaPincodeAction, toggleAreaAction, updateAreaAction } from '@/lib/admin-actions';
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
        Areas customers pick from in the website search (any city). Owners type their own area; a new one is added here when its space is published. Renaming an area also renames it on its spaces.
      </p>
      <Flash {...flash} />

      <form action={createAreaAction} className="card filter-bar">
        <div className="field">
          <label htmlFor="new-name">New area</label>
          <input id="new-name" name="name" required minLength={2} maxLength={120} placeholder="Andheri West" />
        </div>
        <div className="field">
          <label htmlFor="new-city">City</label>
          <input id="new-city" name="city" required minLength={2} maxLength={80} list="new-city-list" defaultValue="Pune" />
          <datalist id="new-city-list">
            {[...new Set([...CITIES, ...items.map((a) => a.city)])].map((c) => <option key={c} value={c} />)}
          </datalist>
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
            <tr><th>City</th><th>Area</th><th>Order</th><th>Pincodes</th><th>Spaces</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className={a.isActive ? undefined : 'row-off'}>
                <td><span className="city-pill">{a.city}</span></td>
                <td colSpan={2}>
                  <form action={updateAreaAction} className="inline-form">
                    <input type="hidden" name="id" value={a.id} />
                    <input name="name" defaultValue={a.name} required minLength={2} maxLength={120} aria-label="Area name" />
                    <input name="sortOrder" type="number" min={0} max={1000} defaultValue={a.sortOrder} aria-label="Order" style={{ width: 90 }} />
                    <button className="btn btn-ghost btn-small" type="submit">Save</button>
                  </form>
                </td>
                <td>
                  <div className="pin-chips">
                    {a.pincodes.map((p) => (
                      <form key={p.pincode} action={removeAreaPincodeAction} className="pin-chip" title={p.postOffices}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="pincode" value={p.pincode} />
                        <span>{p.pincode}</span>
                        <button type="submit" aria-label={`Remove pincode ${p.pincode} from ${a.name}`}>×</button>
                      </form>
                    ))}
                    {a.pincodes.length === 0 && <span className="badge badge-warn">No pincode yet</span>}
                  </div>
                  <form action={addAreaPincodeAction} className="inline-form" style={{ marginTop: 6 }}>
                    <input type="hidden" name="id" value={a.id} />
                    <input name="pincode" inputMode="numeric" pattern="\d{6}" maxLength={6} required placeholder="411045" aria-label={`Add a pincode to ${a.name}`} style={{ width: 100 }} />
                    <button className="btn btn-ghost btn-small" type="submit">Add</button>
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
