import Link from 'next/link';
import { PROPERTY_VERIFICATION_STATUSES, type AdminPropertyVerification } from '@elite/shared';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { istDateTime, SPACE_STATUS_LABELS } from '@/lib/format';

export const metadata = { title: 'BG verification' };

const TAB: Record<string, string> = { '': 'To check', submitted: 'Sent', changes_requested: 'Changes asked', verified: 'Verified', not_started: 'Not started' };

export default async function PropertyQueuePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePagePermission('/admin/properties', 'properties.verify');
  const sp = await searchParams;
  const status = (PROPERTY_VERIFICATION_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : '';
  const { items } = await api<{ items: AdminPropertyVerification[] }>(`/api/admin/properties${status ? `?status=${status}` : ''}`);
  return (
    <div className="stack">
      <h1 className="admin-title">BG verification</h1>
      <p className="muted" style={{ margin: 0 }}>
        Background verification of new spaces: the owner&apos;s ID, ownership documents, electricity bill and optional walkthrough
        video, a site visit, and every space detail (read-only). Send each space for final approval, or back to the owner.
      </p>
      <nav className="tabs" aria-label="Status" style={{ alignSelf: 'flex-start' }}>
        {['', 'submitted', 'changes_requested', 'verified', 'not_started'].map((s) => (
          <Link key={s || 'todo'} href={s ? `/admin/properties?status=${s}` : '/admin/properties'} className={`tab ${status === s ? 'on' : ''}`}>{TAB[s]}</Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <div className="card muted">Nothing here.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Space</th><th>Owner</th><th>Sent</th><th>Deadline</th><th>Space status</th><th /></tr></thead>
            <tbody>
              {items.map((v) => (
                <tr key={v.spaceId}>
                  <td><strong>{v.spaceName}</strong><div className="faint">{v.locality}</div></td>
                  <td>{v.owner.name ?? 'No name'}<div className="faint">…{v.owner.phoneLast4}</div></td>
                  <td>{v.submittedAt ? istDateTime(v.submittedAt) : <span className="faint">—</span>}</td>
                  <td>{v.deadlineAt ? istDateTime(v.deadlineAt) : <span className="faint">—</span>}</td>
                  <td>{SPACE_STATUS_LABELS[v.spaceStatus] ?? v.spaceStatus}</td>
                  <td><Link href={`/admin/properties/${v.spaceId}`} className="btn btn-ghost btn-small">{v.status === 'submitted' ? 'Check' : 'Open'}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
