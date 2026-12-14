import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { BookingView } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { istDate, istTime, minutesLabel, rupees } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { Stars } from '@/components/Stars';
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
            {b.reschedule.canReschedule && (
              <Link href={`/bookings/${b.id}/reschedule`} className="btn btn-ghost btn-small booking-reschedule">Reschedule ({b.reschedule.remaining} left)</Link>
            )}
            {b.reschedule.pending && (
              <Link href={`/bookings/${b.id}`} className="badge badge-warn booking-reschedule">
                Reschedule requested: {istDate(b.reschedule.pending.newStartsAt)}, {istTime(b.reschedule.pending.newStartsAt)}
              </Link>
            )}
          </div>
          <div className="row">
            <span className="booking-code">{b.code}</span>
            <span className="price">{rupees(b.amountPaise)}</span>
            <StatusBadge status={b.status} />
            {b.status === 'held' && <CancelHoldButton bookingId={b.id} small />}
            {b.canReview && <Link href={`/bookings/${b.id}/review`} className="btn btn-small">Rate your session</Link>}
            {b.reviewRating !== null && <Stars rating={b.reviewRating} />}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="container section stack" style={{ gap: 24 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title">My bookings</h1>
          <p className="page-sub">Your space bookings, upcoming and past.</p>
        </div>
        <div className="page-actions"><Link href="/spaces" className="btn btn-ghost">Find a space</Link></div>
      </div>
      {items.length === 0 ? (
        <div className="empty-state">
                    <p>No bookings yet. Find a space and book your first session.</p>
          <Link href="/spaces" className="btn btn-gradient">Explore spaces</Link>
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
