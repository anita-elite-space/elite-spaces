'use client';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MAX_BOOKING_MINUTES, SLOT_MINUTES, quoteBooking, type AvailabilitySlot, type CustomerPrices } from '@elite/shared';
import { createHoldAction, getAvailabilityAction } from '@/lib/actions';
import { istTime, istToday, minutesLabel, rupees } from '@/lib/format';

interface Props {
  spaceId: number;
  pricePerHourPaise: number;
  prices: CustomerPrices;
  /** Refundable security deposit added to the payment (0 = none). */
  depositPaise: number;
  minBookingMinutes: number;
  initialDate: string;
  signedIn: boolean;
  returnTo: string;
}

export function BookingPicker({ spaceId, pricePerHourPaise, prices, depositPaise, minBookingMinutes, initialDate, signedIn, returnTo }: Props) {
  const router = useRouter();
  const [date, setDate] = useState(initialDate);
  const [slots, setSlots] = useState<AvailabilitySlot[] | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [duration, setDuration] = useState(minBookingMinutes);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [holding, startHolding] = useTransition();
  const [acceptDamage, setAcceptDamage] = useState(false);

  const load = useCallback(
    (d: string) =>
      startLoading(async () => {
        setStart(null);
        setError(null);
        const res = await getAvailabilityAction(spaceId, d);
        if (res.ok) setSlots(res.data.slots);
        else {
          setSlots([]);
          setError(res.message);
        }
      }),
    [spaceId],
  );

  useEffect(() => load(date), [date, load]);

  /** Longest run of back-to-back free slots from the chosen start. */
  const maxMinutes = useMemo(() => {
    if (start === null || !slots) return 0;
    let minutes = 0;
    for (let i = start; i < slots.length && slots[i].available; i++) {
      if (i > start && slots[i].startsAt !== slots[i - 1].endsAt) break;
      minutes += SLOT_MINUTES;
    }
    return Math.min(minutes, MAX_BOOKING_MINUTES);
  }, [start, slots]);

  const durations = useMemo(() => {
    const out: number[] = [];
    for (let m = minBookingMinutes; m <= maxMinutes; m += SLOT_MINUTES) out.push(m);
    return out;
  }, [minBookingMinutes, maxMinutes]);

  const pick = (i: number) => {
    setError(null);
    setStart(i);
    setDuration(minBookingMinutes);
  };

  const inRange = (i: number) => start !== null && i > start && i < start + duration / SLOT_MINUTES;
  const chosen = start !== null && slots ? slots[start] : null;
  const fits = durations.includes(duration);
  // When the booking ends: the next slot is NOT part of it (it stays free for the next customer).
  const endsAt = chosen && fits ? new Date(new Date(chosen.startsAt).getTime() + duration * 60_000).toISOString() : null;
  const endsHere = (s: AvailabilitySlot) => endsAt !== null && s.startsAt === endsAt;
  // Same rules as the server (time of day, weekend, packages), so the customer sees exactly what they will pay.
  const quote = useMemo(() => {
    if (!chosen) return null;
    const local = new Date(new Date(chosen.startsAt).getTime() + 330 * 60_000); // India time (UTC+5:30)
    return quoteBooking(prices, pricePerHourPaise, local.getUTCDay(), local.getUTCHours() * 60 + local.getUTCMinutes(), duration);
  }, [chosen, prices, pricePerHourPaise, duration]);

  const hold = () => {
    if (!chosen) return;
    if (!signedIn) {
      router.push(`/signin?next=${encodeURIComponent(returnTo)}`);
      return;
    }
    startHolding(async () => {
      const res = await createHoldAction(spaceId, chosen.startsAt, duration, acceptDamage);
      if (res.ok) {
        router.push(`/bookings/${res.data.id}`);
      } else if (res.code === 'unauthorized') {
        router.push(`/signin?next=${encodeURIComponent(returnTo)}`);
      } else {
        setError(res.message);
        if (res.code === 'slot_taken') load(date);
      }
    });
  };

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="booking-date">Date</label>
        <input id="booking-date" type="date" min={istToday()} max={istToday(60)} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>

      <div>
        <label>Start time</label>
        <p className="faint slot-help">Pick your start time. Each slot is 30 minutes; your booking ends at the time shown.</p>
        {loading || slots === null ? (
          <p className="faint">Loading times…</p>
        ) : slots.length === 0 ? (
          <p className="faint">Closed on this day.</p>
        ) : (
          <div className="slots" role="group" aria-label="Start times">
            {slots.map((s, i) => (
              <button
                key={s.startsAt}
                type="button"
                className={`slot${inRange(i) ? ' in-range' : ''}${endsHere(s) ? ' ends-here' : ''}`}
                disabled={!s.available}
                aria-pressed={start === i}
                onClick={() => pick(i)}
                title={endsHere(s) ? 'Your booking ends here; this slot is not included' : undefined}
              >
                {istTime(s.startsAt)}
                {endsHere(s) && <span className="slot-ends">ends</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {chosen && (
        <div className="field">
          <label htmlFor="duration">Duration</label>
          {durations.length === 0 ? (
            <p className="alert alert-warn">Not enough free time after {istTime(chosen.startsAt)} for the {minutesLabel(minBookingMinutes)} minimum.</p>
          ) : (
            <select id="duration" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {durations.map((m) => (
                <option key={m} value={m}>
                  {minutesLabel(m)} (until {istTime(new Date(new Date(chosen.startsAt).getTime() + m * 60_000).toISOString())})
                </option>
              ))}
            </select>
          )}
          {endsAt && chosen && (
            <p className="booking-range">
              Your booking: <strong>{istTime(chosen.startsAt)} – {istTime(endsAt)}</strong> ({minutesLabel(duration)})
            </p>
          )}
        </div>
      )}

      {error && <p className="alert alert-bad">{error}</p>}

      {chosen && fits && quote && (
        <div className="quote">
          {quote.lines.map((l) => (
            <div key={l.label} className="quote-line">
              <span className="muted">{l.label}</span>
              <span>{rupees(l.amountPaise)}</span>
            </div>
          ))}
          {depositPaise > 0 && (
            <div className="quote-line">
              <span className="muted">Refundable security deposit</span>
              <span>{rupees(depositPaise)}</span>
            </div>
          )}
          <div className="quote-total">
            <span>{depositPaise > 0 ? 'You pay now' : `Total for ${minutesLabel(duration)}`}</span>
            <span className="price">{rupees(quote.amountPaise + depositPaise)}</span>
          </div>
          {depositPaise > 0 && <p className="quote-note-faint">The deposit comes back 48 hours after your booking if there is no damage (minus Razorpay’s small payment fee on it), or at once if you cancel.</p>}
          {quote.plan !== 'hourly' && <p className="quote-note">Package price applied: cheaper than paying by the hour.</p>}
        </div>
      )}

      {chosen && fits && signedIn && (
        <label className="check">
          <input type="checkbox" checked={acceptDamage} onChange={(e) => setAcceptDamage(e.target.checked)} />
          <span>I’m responsible for any damage to the space or equipment during my booking.</span>
        </label>
      )}
      <button className="btn" type="button" onClick={hold} disabled={!chosen || !fits || holding || (signedIn && !acceptDamage)}>
        {holding ? 'Holding…' : signedIn ? 'Hold this slot' : 'Sign in to book'}
      </button>
      <p className="faint" style={{ margin: 0 }}>
        We hold the slot for 10 minutes while you pay. You will not be charged yet.
      </p>
    </div>
  );
}
