import Link from 'next/link';
import type { OwnerDashboardSummary } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { BookingCard } from '@/components/owner/BookingCard';
import { api } from '@/lib/api';
import { ownerOrNull } from '@/lib/owner';

export const metadata = { title: 'Overview' };

export default async function OwnerOverviewPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await ownerOrNull();
  if (!me) return null;
  const sp = await searchParams;
  const s = await api<OwnerDashboardSummary>('/api/owner/summary');
  const firstName = me?.name?.split(' ')[0];
  const live = s.studios.filter((x) => x.status === 'verified').length;

  return (
    <div className="stack-lg">
      <div className="admin-hero">
        <div className="stack-sm">
          <span className="admin-hero-date">Studio dashboard</span>
          <h1 className="admin-hero-title">Hi{firstName ? ` ${firstName}` : ''} 👋</h1>
          <p className="admin-hero-sub">
            {s.requests.length > 0
              ? `${s.requests.length} booking request${s.requests.length === 1 ? '' : 's'} waiting for your answer.`
              : s.studios.length === 0 ? 'Add your first studio to start getting bookings.' : 'All caught up. Here is your day.'}
          </p>
        </div>
        <Link href="/owner/studios/new" className="btn btn-white">+ Add a studio</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <div className="stat-grid">
        <Link href="/owner/bookings?tab=requests" className="stat type-podcast">
          <span className="stat-icon" aria-hidden>⏳</span>
          <div className="stat-value">{s.requests.length}</div>
          <div className="stat-label">Requests waiting</div>
        </Link>
        <Link href="/owner/calendar" className="stat type-dance">
          <span className="stat-icon" aria-hidden>📅</span>
          <div className="stat-value">{s.today.length}</div>
          <div className="stat-label">Bookings today</div>
        </Link>
        <Link href="/owner/bookings?tab=upcoming" className="stat type-music">
          <span className="stat-icon" aria-hidden>🗓️</span>
          <div className="stat-value">{s.next7Days}</div>
          <div className="stat-label">Next 7 days</div>
        </Link>
        <Link href="/owner/studios" className="stat type-fitness">
          <span className="stat-icon" aria-hidden>🏢</span>
          <div className="stat-value">{live}/{s.studios.length}</div>
          <div className="stat-label">Studios live</div>
        </Link>
      </div>

      {s.studios.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden>🏗️</span>
          <p>You have no studios yet. Add one: details, opening hours and photos, then send it to us for review.</p>
          <Link href="/owner/studios/new" className="btn btn-gradient">+ Add my first studio</Link>
        </div>
      ) : (
        <>
          <section className="stack">
            <h2 className="section-title">⏳ Booking requests</h2>
            {s.requests.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No requests waiting. Studios with instant booking confirm automatically.</p>
            ) : (
              s.requests.map((b) => <BookingCard key={b.id} b={b} back="/owner" />)
            )}
          </section>
          <section className="stack">
            <h2 className="section-title">📅 Today</h2>
            {s.today.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No bookings today.</p>
            ) : (
              s.today.map((b) => <BookingCard key={b.id} b={b} back="/owner" />)
            )}
          </section>
          <section className="stack">
            <h2 className="section-title">🏢 My studios</h2>
            <div className="stack-sm">
              {s.studios.map((st) => (
                <Link key={st.id} href={`/owner/studios/${st.id}`} className="list-item">
                  <span className="chat-item-icon" aria-hidden>🏢</span>
                  <div className="chat-item-main">
                    <strong>{st.name}</strong>
                    <span className="faint">{st.instantBook ? '⚡ Instant booking' : '✋ You approve each booking'}{st.reviewNote && st.status === 'draft' ? ` · Our note: ${st.reviewNote}` : ''}</span>
                  </div>
                  <SpaceStatusBadge status={st.status} />
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
