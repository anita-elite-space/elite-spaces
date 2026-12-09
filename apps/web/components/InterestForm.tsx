'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { ENQUIRY_EVENT_TYPES, TALENT_CITIES } from '@elite/shared';
import { expressInterestAction } from '@/lib/actions';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, istToday, minutesLabel, rupeesToPaise } from '@/lib/format';

interface Props {
  slug: string;
  talentName: string;
  signedIn: boolean;
  defaultEventType?: string;
  /** 🛡️ Police verified: may take events with children. */
  policeVerified?: boolean;
}

const DURATIONS = [30, 60, 90, 120, 180, 240, 360, 480];

/** The "I'm interested" box. Sends an enquiry to our team, who check availability and send a quote (rules section 8). */
export function InterestForm({ slug, talentName, signedIn, defaultEventType, policeVerified }: Props) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!signedIn) {
    return (
      <div className="stack" style={{ gap: 10 }}>
        <Link href={`/signin?next=${encodeURIComponent(`/talent/${slug}`)}`} className="btn btn-gradient btn-big">
          💜 I’m interested
        </Link>
        <p className="faint" style={{ margin: 0 }}>Sign in with your mobile number so our team can call you back.</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="interest-done">
        <span aria-hidden>🎉</span>
        <strong>Thanks! We got your request.</strong>
        <p>Our team will check {talentName}’s availability and call you with a quote, usually within 4 working hours.</p>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="stack" style={{ gap: 10 }}>
        <button className="btn btn-gradient btn-big" type="button" onClick={() => setOpen(true)}>
          💜 I’m interested
        </button>
        <p className="faint" style={{ margin: 0 }}>Tell us about your event. It takes a minute.</p>
      </div>
    );
  }

  function submit(form: FormData) {
    setError(null);
    const get = (k: string) => String(form.get(k) ?? '').trim();
    const budgetText = get('budget');
    const budgetPaise = budgetText ? rupeesToPaise(budgetText) : null;
    if (budgetText && budgetPaise === null) {
      setError('Enter the budget in rupees, like 50000');
      return;
    }
    start(async () => {
      const res = await expressInterestAction(slug, {
        eventType: get('eventType'),
        eventDate: get('eventDate'),
        eventTime: get('eventTime'),
        durationMinutes: Number(get('durationMinutes')),
        city: get('city'),
        venue: get('venue'),
        guests: get('guests') ? Number(get('guests')) : null,
        involvesMinors: form.get('involvesMinors') === 'on',
        budgetPaise,
        message: get('message'),
      });
      if (res.ok) setDone(true);
      else setError(res.message);
    });
  }

  return (
    <form action={submit} className="stack" style={{ gap: 12 }}>
      <div className="field">
        <label htmlFor="eventType">What is the event?</label>
        <select id="eventType" name="eventType" defaultValue={defaultEventType ?? 'wedding'} required>
          {ENQUIRY_EVENT_TYPES.map((e) => (
            <option key={e} value={e}>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</option>
          ))}
        </select>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="eventDate">Date</label>
          <input id="eventDate" name="eventDate" type="date" min={istToday()} required />
        </div>
        <div className="field">
          <label htmlFor="eventTime">Start time</label>
          <input id="eventTime" name="eventTime" type="time" required />
        </div>
        <div className="field">
          <label htmlFor="durationMinutes">Duration</label>
          <select id="durationMinutes" name="durationMinutes" defaultValue="120" required>
            {DURATIONS.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="eventCity">City</label>
          <select id="eventCity" name="city" defaultValue="Pune">
            {TALENT_CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="venue">Venue (optional)</label>
        <input id="venue" name="venue" maxLength={255} placeholder="e.g. Lawns in Baner, or our office" />
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="guests">Guests (optional)</label>
          <input id="guests" name="guests" type="number" min={1} max={100000} placeholder="150" />
        </div>
        <div className="field">
          <label htmlFor="budget">Budget ₹ (optional)</label>
          <input id="budget" name="budget" inputMode="decimal" placeholder="50000" />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" name="involvesMinors" />
        <span>
          This event involves children (under 18)
          <span className="faint perm-help">
            {policeVerified ? 'This talent is 🛡️ police verified.' : 'Only 🛡️ police-verified talent can take events with children.'}
          </span>
        </span>
      </label>
      <div className="field">
        <label htmlFor="message">Requirements (optional)</label>
        <textarea id="message" name="message" rows={3} maxLength={1000} placeholder="Style, songs, rehearsals, dress code…" />
      </div>
      {error && <div className="alert alert-bad" role="alert">{error}</div>}
      <button className="btn btn-gradient" type="submit" disabled={pending}>
        {pending ? 'Sending…' : 'Send to Elite Spaces team'}
      </button>
    </form>
  );
}
