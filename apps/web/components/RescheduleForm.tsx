'use client';
// Move a confirmed booking: pick a day within the allowed window, then one of the free start times that keep the same
// length and price. Instant-booking spaces move at once; others send a request to the space owner.
import { useCallback, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { getRescheduleOptionsAction, rescheduleAction, type RescheduleOptions } from '@/lib/actions';
import { istDate, istTime, minutesLabel } from '@/lib/format';

interface Props {
  bookingId: string;
  currentStartsAt: string;
  durationMinutes: number;
  initial: RescheduleOptions;
}

export function RescheduleForm({ bookingId, currentStartsAt, durationMinutes, initial }: Props) {
  const router = useRouter();
  const [date, setDate] = useState(initial.date);
  const [options, setOptions] = useState(initial);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();

  const load = useCallback(
    (d: string) =>
      startLoading(async () => {
        setChosen(null);
        setError(null);
        const res = await getRescheduleOptionsAction(bookingId, d);
        if (res.ok) setOptions(res.data);
        else setError(res.message);
      }),
    [bookingId],
  );
  useEffect(() => {
    if (date !== initial.date) load(date);
  }, [date, initial.date, load]);

  const pick = options.slots.find((s) => s.startsAt === chosen);
  const save = () =>
    startSaving(async () => {
      if (!chosen) return;
      setError(null);
      const res = await rescheduleAction(bookingId, chosen);
      if (!res.ok) {
        setError(res.message);
        if (res.code === 'slot_taken') load(date);
        return;
      }
      const msg = res.data.status === 'moved' ? 'Your booking was moved.' : 'Request sent. The space owner will answer within 24 hours; until then your booking keeps its time.';
      router.push(`/bookings/${encodeURIComponent(bookingId)}?ok=${encodeURIComponent(msg)}`);
    });

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Now: <strong>{istDate(currentStartsAt)}, {istTime(currentStartsAt)}</strong> ({minutesLabel(durationMinutes)}). You can move it to a free
        time with the same length and price.
      </p>
      <div className="field">
        <label htmlFor="rs-date">New date</label>
        <input id="rs-date" type="date" value={date} min={options.window.from} max={options.window.to} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div>
        <label>New start time</label>
        {loading ? (
          <p className="faint">Loading times…</p>
        ) : options.slots.length === 0 ? (
          <p className="faint">No free times with the same price on this day. Try another day.</p>
        ) : (
          <div className="slots" role="group" aria-label="New start times">
            {options.slots.map((s) => (
              <button key={s.startsAt} type="button" className="slot" aria-pressed={chosen === s.startsAt} onClick={() => setChosen(s.startsAt)}>
                {istTime(s.startsAt)}
              </button>
            ))}
          </div>
        )}
      </div>
      {pick && (
        <p className="booking-range">
          New time: <strong>{istDate(pick.startsAt)}, {istTime(pick.startsAt)} – {istTime(pick.endsAt)}</strong>
        </p>
      )}
      {error && <p className="alert alert-bad">{error}</p>}
      <div className="row">
        <button className="btn" type="button" onClick={save} disabled={!chosen || saving}>{saving ? 'Saving…' : 'Reschedule booking'}</button>
      </div>
    </div>
  );
}
