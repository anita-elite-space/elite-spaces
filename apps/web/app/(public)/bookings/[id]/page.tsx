import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { BookingView } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import { istDate, istTime, minutesLabel, rupees } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { CancelHoldButton, Countdown } from '@/components/HoldActions';

export const metadata: Metadata = { title: 'Booking' };

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}`);
  let b: BookingView;
  try {
    b = await api<BookingView>(`/api/bookings/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const held = b.status === 'held' && b.holdExpiresAt;

  return (
    <div className="container section" style={{ maxWidth: 640 }}>
      <div className="card stack" style={{ gap: 16 }}>
        <div className="row">
          <h1 style={{ fontSize: '1.5rem', margin: 0 }}>{b.spaceName}</h1>
          <span className="spacer" />
          <StatusBadge status={b.status} />
        </div>
        <div className="muted">
          {istDate(b.startsAt)} · {istTime(b.startsAt)} to {istTime(b.endsAt)} ({minutesLabel(b.durationMinutes)})
        </div>
        <div className="row">
          <span>Booking code</span>
          <span className="spacer" />
          <span className="booking-code">{b.code}</span>
        </div>
        <p className="faint" style={{ margin: 0 }}>Show this code at the studio. The studio only gets your first name and this code.</p>
        <div className="row">
          <span>Total</span>
          <span className="spacer" />
          <span className="price" style={{ fontSize: '1.3rem' }}>
            {rupees(b.amountPaise)}
          </span>
        </div>

        {held ? (
          <div className="stack hold-box" style={{ alignItems: 'center', textAlign: 'center' }}>
            <span className="muted">Your slot is held for</span>
            <Countdown until={b.holdExpiresAt!} />
            <p className="alert alert-warn" style={{ margin: 0 }}>
              Online payment (UPI and cards) is coming soon. This hold will be released automatically when the timer ends.
            </p>
            <div className="row">
              <button className="btn" disabled>
                Pay {rupees(b.amountPaise)}
              </button>
              <CancelHoldButton bookingId={b.id} />
            </div>
          </div>
        ) : b.status === 'cancelled' ? (
          <p className="alert alert-bad" style={{ margin: 0 }}>
            This booking is cancelled and the time has been released.
          </p>
        ) : null}

        <div className="row">
          <Link href="/bookings">← My bookings</Link>
          <span className="spacer" />
          <Link href={`/spaces/${b.spaceId}`}>View studio</Link>
        </div>
      </div>
    </div>
  );
}
