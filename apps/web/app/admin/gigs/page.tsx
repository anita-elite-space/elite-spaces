import Link from 'next/link';
import { GIG_STATUSES, type AdminGig } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, GIG_STATUS_LABELS, istDayTime, TALENT_CATEGORY_EMOJI } from '@/lib/format';

export const metadata = { title: 'Gigs' };

export default async function GigsPage({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/gigs', 'talent.manage');
  const sp = await searchParams;
  const status = (GIG_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const { items } = await api<{ items: AdminGig[] }>(`/api/admin/gigs${status ? `?status=${status}` : ''}`);

  return (
    <div className="stack">
      <div className="row">
        <h1 className="admin-title">📋 Gigs</h1>
        <div className="spacer" />
        <Link href="/admin/gigs/new" className="btn">+ Post a gig</Link>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Post an event requirement to matching verified talent. They apply with their price; you send the best (up to 3) to the customer.
      </p>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="chips">
        <Link href="/admin/gigs" className={`chip ${!status ? 'chip-on' : ''}`}>All</Link>
        {GIG_STATUSES.map((s) => (
          <Link key={s} href={`/admin/gigs?status=${s}`} className={`chip ${status === s ? 'chip-on' : ''}`}>{GIG_STATUS_LABELS[s].text}</Link>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="card muted">No gigs yet. Click “+ Post a gig”, or post one from a match request.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Gig</th><th>Event</th><th>Apply by</th><th>Applications</th><th>Status</th></tr>
            </thead>
            <tbody>
              {items.map((g) => (
                <tr key={g.id}>
                  <td>
                    <Link href={`/admin/gigs/${g.id}`} className="strong-link">{g.title}</Link>
                    <div className="faint">{g.categories.map((c) => TALENT_CATEGORY_EMOJI[c]).join(' ')}{g.matchRequestId ? ` · 🎯 from request #${g.matchRequestId}` : ''}</div>
                  </td>
                  <td>{EVENT_TYPE_EMOJI[g.eventType]} {EVENT_TYPE_LABELS[g.eventType]}<div className="faint">{g.eventDate}</div></td>
                  <td>{istDayTime(g.applyBy)}</td>
                  <td>{g.applicationCount}</td>
                  <td><span className={`badge ${GIG_STATUS_LABELS[g.status].tone}`}>{GIG_STATUS_LABELS[g.status].text}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
