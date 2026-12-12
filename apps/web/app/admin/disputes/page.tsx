import Link from 'next/link';
import { DISPUTE_ISSUE_LABELS, DISPUTE_STATUSES, type AdminBookingDispute } from '@elite/shared';
import { DISPUTE_STATUS_LABELS } from '@/components/DisputeDetails';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { istDateTime } from '@/lib/format';

export const metadata = { title: 'Space reports' };

export default async function AdminDisputesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePagePermission('/admin/disputes', 'payments.manage');
  const sp = await searchParams;
  const status = (DISPUTE_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : 'open';
  const { items } = await api<{ items: AdminBookingDispute[] }>(`/api/admin/disputes?status=${status}`);
  return (
    <div className="stack">
      <h1 className="admin-title">Space reports</h1>
      <p className="muted" style={{ margin: 0 }}>Customers reporting a space was not clean or not ready. Open reports hold the booking out of the owner&apos;s payout until you decide.</p>
      <nav className="tabs" aria-label="Report status" style={{ alignSelf: 'flex-start' }}>
        {DISPUTE_STATUSES.map((s) => (
          <Link key={s} href={`/admin/disputes?status=${s}`} className={`tab ${status === s ? 'on' : ''}`}>{s === 'open' ? 'Open' : DISPUTE_STATUS_LABELS[s].text}</Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <div className="card muted">No reports here.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Reported</th><th>Space</th><th>Issue</th><th>Owner replied</th><th>Strikes (90 days)</th><th /></tr></thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id}>
                  <td className="nowrap">{istDateTime(d.createdAt)}<div className="faint"><span className="booking-code">{d.bookingCode}</span></div></td>
                  <td>{d.spaceName}<div className="faint">{d.owner.name ?? 'Owner'}</div></td>
                  <td>{DISPUTE_ISSUE_LABELS[d.issue]}</td>
                  <td>{d.ownerReply ? 'Yes' : <span className="faint">Not yet</span>}</td>
                  <td>{d.strikes > 0 ? <span className={`badge ${d.strikes >= 2 ? 'badge-bad' : 'badge-warn'}`}>{d.strikes}</span> : <span className="faint">0</span>}</td>
                  <td><Link href={`/admin/disputes/${d.id}`} className="btn btn-ghost btn-small">{d.status === 'open' ? 'Decide' : 'View'}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
