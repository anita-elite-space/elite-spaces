import Link from 'next/link';
import { OWNER_BOOKING_TABS, type OwnerBooking } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { BookingCard } from '@/components/owner/BookingCard';
import { api } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Bookings' };

const TABS: Record<string, { label: string; empty: string }> = {
  requests: { label: '⏳ Requests', empty: 'No requests waiting for your answer.' },
  upcoming: { label: '📅 Upcoming', empty: 'No upcoming bookings yet.' },
  past: { label: '✅ Past', empty: 'No past bookings yet.' },
  cancelled: { label: '✖ Cancelled', empty: 'No cancelled bookings.' },
};

export default async function OwnerBookingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/bookings');
  const sp = await searchParams;
  const tab = (OWNER_BOOKING_TABS as readonly string[]).includes(sp.tab ?? '') ? sp.tab! : 'requests';
  const { items } = await api<{ items: OwnerBooking[] }>(`/api/owner/booking-list?tab=${tab}`);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">📅 Bookings</h1>
          <p className="page-sub">Requests need your answer within 24 hours (and at least 2 hours before the start), or they are declined automatically.</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="tabs" aria-label="Booking lists" style={{ alignSelf: 'flex-start' }}>
        {OWNER_BOOKING_TABS.map((t) => (
          <Link key={t} href={`/owner/bookings?tab=${t}`} className={`tab ${tab === t ? 'on' : ''}`}>{TABS[t].label}</Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <div className="empty-state"><span aria-hidden>📭</span><p>{TABS[tab].empty}</p></div>
      ) : (
        items.map((b) => <BookingCard key={b.id} b={b} back={`/owner/bookings?tab=${tab}`} />)
      )}
    </div>
  );
}
