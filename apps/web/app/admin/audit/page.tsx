import Link from 'next/link';
import { AUDIT_AREA_KEYS, AUDIT_AREAS, AUDIT_LABELS, type AdminAuditEntry } from '@elite/shared';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { istDateTime } from '@/lib/format';

export const metadata = { title: 'Audit log' };

const ROLE: Record<string, string> = { admin: 'Admin', owner: 'Space owner', renter: 'Customer', deleted: 'Deleted account' };
const KEYS = ['who', 'actorId', 'area', 'action', 'from', 'to', 'entity', 'entityId'] as const;
const VALID: Record<(typeof KEYS)[number], RegExp> = {
  who: /^.{1,60}$/, actorId: /^\d{1,15}$/, area: /^[a-z]{2,20}$/, action: /^[a-z_]{2,80}$/,
  from: /^\d{4}-\d{2}-\d{2}$/, to: /^\d{4}-\d{2}-\d{2}$/, entity: /^[a-z_]{2,60}$/, entityId: /^\d{1,15}$/,
};

/** Every recorded action on the platform (read-only). Only for admins with "Manage admins". */
export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePagePermission('/admin/audit', 'admins.manage');
  const sp = await searchParams;
  const filters: Record<string, string> = {};
  for (const k of KEYS) if (sp[k] && VALID[k].test(sp[k]!.trim())) filters[k] = sp[k]!.trim();
  const page = new URLSearchParams({ ...filters, ...(sp.before && /^\d{1,15}$/.test(sp.before) ? { before: sp.before } : {}) });
  const { items, nextBefore } = await api<{ items: AdminAuditEntry[]; nextBefore: number | null }>(`/api/admin/audit?${page}`);
  const filterQuery = new URLSearchParams(filters).toString();
  const actions = Object.entries(AUDIT_LABELS).sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="stack">
      <div className="row">
        <h1 className="admin-title">Audit log</h1>
        <div className="spacer" />
        <a href={`/admin/audit/export${filterQuery ? `?${filterQuery}` : ''}`} className="btn btn-ghost btn-small">Export CSV</a>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Every approval, change, booking step, refund, payout and admin action, newest first. Entries cannot be edited or deleted.
      </p>

      <form className="filter-bar" method="get">
        {filters.actorId && <input type="hidden" name="actorId" value={filters.actorId} />}
        {filters.entity && <input type="hidden" name="entity" value={filters.entity} />}
        {filters.entityId && <input type="hidden" name="entityId" value={filters.entityId} />}
        <div className="field">
          <label htmlFor="who">Who</label>
          <input id="who" name="who" defaultValue={filters.who ?? ''} placeholder="Name or phone" />
        </div>
        <div className="field">
          <label htmlFor="area">Area</label>
          <select id="area" name="area" defaultValue={filters.area ?? ''}>
            <option value="">All areas</option>
            {AUDIT_AREA_KEYS.map((a) => <option key={a} value={a}>{AUDIT_AREAS[a].label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="action">Action</label>
          <select id="action" name="action" defaultValue={filters.action ?? ''}>
            <option value="">All actions</option>
            {actions.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">From</label>
          <input id="from" name="from" type="date" defaultValue={filters.from ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="to">To</label>
          <input id="to" name="to" type="date" defaultValue={filters.to ?? ''} />
        </div>
        <button className="btn btn-ghost" type="submit">Show</button>
        {filterQuery && <Link href="/admin/audit" className="btn btn-ghost">Clear</Link>}
      </form>
      {(filters.actorId || filters.entityId) && (
        <p className="faint" style={{ margin: 0 }}>
          Showing only {filters.actorId ? 'what one person did' : 'one item'}. <Link href="/admin/audit">Show everything</Link>
        </p>
      )}

      {items.length === 0 ? (
        <div className="card muted">Nothing recorded for these filters.</div>
      ) : (
        <div className="table-wrap">
          <table className="table audit-table">
            <thead>
              <tr><th>When</th><th>Who</th><th>What</th><th>Item</th><th>Details</th></tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{istDateTime(e.at)}</td>
                  <td>
                    {e.actor ? (
                      <Link href={`/admin/audit?actorId=${e.actor.id}`} className="strong-link">{e.actor.name ?? 'No name'}</Link>
                    ) : <strong>Automatic</strong>}
                    <div className="faint">{e.actor ? `${ROLE[e.actor.role] ?? e.actor.role}${e.actor.phoneLast4 ? ` · …${e.actor.phoneLast4}` : ''}` : 'System job'}</div>
                  </td>
                  <td>{e.label}</td>
                  <td>{e.link ? <Link href={e.link} className="strong-link">{e.subject}</Link> : (e.subject ?? <span className="faint">—</span>)}</td>
                  <td>
                    {e.meta ? (
                      <details>
                        <summary className="faint">Show</summary>
                        <pre className="audit-meta">{JSON.stringify(e.meta, null, 2)}</pre>
                      </details>
                    ) : <span className="faint">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextBefore && (
        <Link href={`/admin/audit?${new URLSearchParams({ ...filters, before: String(nextBefore) })}`} className="btn btn-ghost" style={{ alignSelf: 'flex-start' }}>
          Show older
        </Link>
      )}
    </div>
  );
}
