import Link from 'next/link';
import { MATCH_STATUSES, type AdminMatchRequest } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, istDayTime, MATCH_STATUS_LABELS, TALENT_CATEGORY_EMOJI } from '@/lib/format';

export const metadata = { title: 'Match requests' };

const ADMIN_STATUS: Record<string, string> = {
  new: 'New', more_requested: 'Wants other options', shortlisted: 'Shortlist sent', picked: 'Picked', cancelled: 'Cancelled', closed: 'Closed',
};

export default async function MatchRequestsPage({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/matches', 'talent.manage');
  const sp = await searchParams;
  const status = (MATCH_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const { items } = await api<{ items: AdminMatchRequest[] }>(`/api/admin/matches${status ? `?status=${status}` : ''}`);

  return (
    <div className="stack">
      <h1 className="admin-title">🎯 Match requests</h1>
      <p className="muted" style={{ margin: 0 }}>
        Customers who asked us to find talent. Send a shortlist of up to 3 within 6 working hours (9 am to 9 pm, every day).
      </p>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="chips">
        <Link href="/admin/matches" className={`chip ${!status ? 'chip-on' : ''}`}>All</Link>
        {MATCH_STATUSES.map((s) => (
          <Link key={s} href={`/admin/matches?status=${s}`} className={`chip ${status === s ? 'chip-on' : ''}`}>{ADMIN_STATUS[s]}</Link>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="card muted">No match requests {status ? `marked “${ADMIN_STATUS[status]}”` : 'yet'}.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Request</th><th>Customer</th><th>Event</th><th>Respond by</th><th>Status</th></tr>
            </thead>
            <tbody>
              {items.map((r) => {
                const waiting = r.status === 'new' || r.status === 'more_requested';
                return (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/matches/${r.id}`} className="strong-link">#{r.id}</Link>
                      <div className="faint">{r.categories.map((c) => TALENT_CATEGORY_EMOJI[c]).join(' ')}</div>
                    </td>
                    <td>{r.customer.name ?? '—'}<div className="faint">{r.customer.phone}</div></td>
                    <td>{EVENT_TYPE_EMOJI[r.eventType]} {EVENT_TYPE_LABELS[r.eventType]}<div className="faint">{r.eventDate}</div></td>
                    <td>
                      {waiting ? (
                        <span className={r.overdue ? 'overdue' : ''}>{r.overdue ? '⚠️ Overdue · ' : ''}{istDayTime(r.dueAt)}</span>
                      ) : (
                        <span className="faint">—</span>
                      )}
                    </td>
                    <td><span className={`badge ${MATCH_STATUS_LABELS[r.status]?.tone ?? ''}`}>{ADMIN_STATUS[r.status]}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
