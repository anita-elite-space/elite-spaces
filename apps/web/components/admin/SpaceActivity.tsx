// Activity of one space on its admin page (everything recorded for it, incl. price changes).
import Link from 'next/link';
import type { AdminAuditEntry } from '@elite/shared';
import { istDateTime } from '@/lib/format';

export function SpaceActivity({ items, spaceId, canSeeFullLog }: { items: AdminAuditEntry[]; spaceId: number; canSeeFullLog: boolean }) {
  return (
    <section id="activity" className="card stack">
      <div className="row">
        <h2 style={{ margin: 0 }}>Activity</h2>
        <div className="spacer" />
        {canSeeFullLog && <Link href={`/admin/audit?entity=space&entityId=${spaceId}`} className="btn btn-ghost btn-small">Open in Audit log</Link>}
      </div>
      {items.length === 0 ? (
        <p className="faint" style={{ margin: 0 }}>Nothing recorded yet.</p>
      ) : (
        <ul className="activity-list">
          {items.slice(0, 20).map((e) => (
            <li key={e.id}>
              <span className="faint nowrap">{istDateTime(e.at)}</span>
              <span><strong>{e.actor ? e.actor.name ?? 'No name' : 'Automatic'}</strong>{e.actor && <span className="faint"> ({e.actor.role === 'admin' ? 'team' : e.actor.role})</span>}</span>
              <span>{e.label}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
