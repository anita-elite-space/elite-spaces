// Reschedule a confirmed booking (up to 24 hours before it starts, at most twice, same length and price).
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { MAX_RESCHEDULES, RESCHEDULE_MIN_HOURS, RESCHEDULE_WINDOW_DAYS, type BookingView } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { RescheduleForm } from '@/components/RescheduleForm';
import { api, ApiError, getMe } from '@/lib/api';
import type { RescheduleOptions } from '@/lib/actions';

export const metadata: Metadata = { title: 'Reschedule booking' };

export default async function ReschedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}/reschedule`);
  let b: BookingView;
  try {
    b = await api<BookingView>(`/api/bookings/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  }
  const original = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(b.startsAt));
  const first = await api<RescheduleOptions>(`/api/bookings/${encodeURIComponent(id)}/reschedule-options?date=${original}`);
  const date = first.window.from > original ? first.window.from : original;
  const initial = date === original ? first : await api<RescheduleOptions>(`/api/bookings/${encodeURIComponent(id)}/reschedule-options?date=${date}`);

  return (
    <div className="container section stack" style={{ maxWidth: 640 }}>
      <BackButton href={`/bookings/${b.id}`} label="Back to your booking" />
      <div className="card stack">
        <h1 style={{ margin: 0 }}>Reschedule · {b.spaceName}</h1>
        <p className="faint" style={{ margin: 0 }}>
          Up to {RESCHEDULE_MIN_HOURS} hours before your booking, to a day within {RESCHEDULE_WINDOW_DAYS} days of it, at most {MAX_RESCHEDULES} times
          ({b.reschedule.remaining} left). If the space approves bookings, the owner confirms the new time.
        </p>
        {initial.blocker || !b.reschedule.canReschedule ? (
          <p className="alert alert-warn" style={{ margin: 0 }}>{initial.blocker ?? 'This booking cannot be rescheduled now.'}</p>
        ) : (
          <RescheduleForm bookingId={b.id} currentStartsAt={b.startsAt} durationMinutes={b.durationMinutes} initial={{ ...initial, date }} />
        )}
      </div>
    </div>
  );
}
