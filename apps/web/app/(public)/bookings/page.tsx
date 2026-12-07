import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { BookingView } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { istDate, istTime, minutesLabel, rupees } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { CancelHoldButton } from '@/components/HoldActions';

export const metadata: Metadata = { title: 'My bookings' };

export default async function BookingsPage() {
  if (!(await getMe())) redirect('/signin?next=/bookings');
  const { items } = await api<{ items: BookingView[] }>('/api/bookings/mine');
  const now = Date.now();
  const upcoming = items.filter((b) => new Date(b.endsAt).getTime() > now && b.status !== 'cancelled');
  const past = items.filter((b) => !upcoming.includes(b));

  const list = (rows: BookingView[]) => (
    <div className="stack">
      {rows.map((b) => (
        <div key={b.id} className="card booking-row">
          <div>
            <Link href={`/bookings/${b.id}`} style={{ fontWeight: 700, textDecoration: 'none' }}>
              {b.spaceName}
            </Link>
            <div className="muted">
              {istDate(b.startsAt)} · {istTime(b.startsAt)}–{istTime(b.endsAt)} ({minutesLabel(b.durationMinutes)})
            </div>
          </div>
          <div className="row">
            <span className="price">{rupees(b.amountPaise)}</span>
            <StatusBadge status={b.status} />
            {b.status === 'held' && <CancelHoldButton bookingId={b.id} small />}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="container section stack" style={{ gap: 24 }}>
      <h1 style={{ margin: 0 }}>My bookings</h1>
      {items.length === 0 ? (
        <div className="card stack">
          <p style={{ margin: 0 }}>No bookings yet.</p>
          <Link href="/spaces" className="btn" style={{ alignSelf: 'flex-start' }}>
            Find a studio
          </Link>
        </div>
      ) : (
        <>
          <section className="stack">
            <h2 style={{ margin: 0 }}>Upcoming</h2>
            {upcoming.length ? list(upcoming) : <p className="muted">Nothing upcoming.</p>}
          </section>
          {past.length > 0 && (
            <section className="stack">
              <h2 style={{ margin: 0 }}>Past and cancelled</h2>
              {list(past)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
