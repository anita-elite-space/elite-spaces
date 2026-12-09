import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ENQUIRY_EVENT_TYPES, MATCH_RESPONSE_HOURS, TALENT_CATEGORIES, TALENT_CITIES } from '@elite/shared';
import { getMe } from '@/lib/api';
import { createMatchAction } from '@/lib/actions';
import { ConductGate } from '@/components/ConductGate';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, istToday, minutesLabel, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Get Matched',
  description: 'Tell us about your event and our team sends you 3 handpicked, verified talents.',
};

const DURATIONS = [60, 90, 120, 180, 240, 360, 480];

export default async function GetMatchedPage({ searchParams }: { searchParams: Promise<{ error?: string; conduct_error?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/talent/match');
  const { error, conduct_error } = await searchParams;

  return (
    <>
      <section className="page-hero">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="hero-glow g3" aria-hidden />
        <div className="container stack" style={{ gap: 14, position: 'relative' }}>
          <span className="eyebrow-x">🎯 Get Matched</span>
          <h1 className="page-hero-title">
            Tell us your event. <span className="grad-text">We find the talent.</span>
          </h1>
          <p className="hero-sub">
            Skip the searching. Our team sends you a shortlist of 3 verified, available talents within {MATCH_RESPONSE_HOURS} working hours
            (9 am to 9 pm, every day).
          </p>
        </div>
      </section>

      <div className="container section" style={{ maxWidth: 860 }}>
        {!me.conductAccepted ? (
          <ConductGate returnTo="/talent/match" error={conduct_error} />
        ) : (
        <form action={createMatchAction} className="stack" style={{ gap: 18 }}>
          {error && <div className="alert alert-bad" role="alert">{error}</div>}

          <section className="card stack">
            <h2 className="form-step"><span>1</span> Who do you need?</h2>
            <div className="category-picker">
              {TALENT_CATEGORIES.filter((c) => c !== 'other').map((c) => (
                <label key={c} className="category-option">
                  <input type="checkbox" name="categories" value={c} defaultChecked={c === 'choreographer'} />
                  <span className="category-face">
                    <span className="category-emoji" aria-hidden>{TALENT_CATEGORY_EMOJI[c]}</span>
                    {TALENT_CATEGORY_LABELS[c]}
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="card stack">
            <h2 className="form-step"><span>2</span> Your event</h2>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="eventType">Event</label>
                <select id="eventType" name="eventType" defaultValue="wedding">
                  {ENQUIRY_EVENT_TYPES.map((e) => <option key={e} value={e}>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="eventDate">Date</label>
                <input id="eventDate" name="eventDate" type="date" min={istToday()} required />
              </div>
              <div className="field">
                <label htmlFor="eventTime">Start time (optional)</label>
                <input id="eventTime" name="eventTime" type="time" />
              </div>
              <div className="field">
                <label htmlFor="durationMinutes">Duration (optional)</label>
                <select id="durationMinutes" name="durationMinutes" defaultValue="">
                  <option value="">Not sure yet</option>
                  {DURATIONS.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="city">City</label>
                <select id="city" name="city" defaultValue="Pune">
                  {TALENT_CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="guests">Guests (optional)</label>
                <input id="guests" name="guests" type="number" min={1} max={100000} placeholder="150" />
              </div>
              <label className="check span-2">
                <input type="checkbox" name="involvesMinors" />
                <span>
                  This event involves children (under 18)
                  <span className="faint perm-help">We will only suggest 🛡️ police-verified talent.</span>
                </span>
              </label>
              <div className="field span-2">
                <label htmlFor="venue">Venue (optional)</label>
                <input id="venue" name="venue" maxLength={255} placeholder="e.g. Lawns in Baner, a hotel ballroom, our office" />
              </div>
            </div>
          </section>

          <section className="card stack">
            <h2 className="form-step"><span>3</span> Budget, style and mood</h2>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="budgetMin">Budget from (₹, optional)</label>
                <input id="budgetMin" name="budgetMin" inputMode="decimal" pattern="\d{1,8}(\.\d{1,2})?" placeholder="20000" />
              </div>
              <div className="field">
                <label htmlFor="budgetMax">Budget up to (₹, optional)</label>
                <input id="budgetMax" name="budgetMax" inputMode="decimal" pattern="\d{1,8}(\.\d{1,2})?" placeholder="50000" />
              </div>
              <div className="field span-2">
                <label htmlFor="style">Style</label>
                <input id="style" name="style" maxLength={255} placeholder="e.g. Bollywood, Punjabi, contemporary, retro" />
              </div>
              <div className="field span-2">
                <label htmlFor="mood">Mood</label>
                <input id="mood" name="mood" maxLength={255} placeholder="e.g. fun and high energy, elegant, emotional" />
              </div>
              <div className="field span-2">
                <label htmlFor="notes">Anything else? (optional)</label>
                <textarea id="notes" name="notes" rows={3} maxLength={1000} placeholder="Rehearsals, family members performing, songs you love…" />
              </div>
            </div>
            <p className="faint" style={{ margin: 0 }}>Please don’t add phone numbers or links. Our team will call you on your registered number.</p>
          </section>

          <div className="row">
            <button className="btn btn-gradient btn-big" type="submit">🎯 Get my matches</button>
            <span className="faint">Free. No obligation to book.</span>
          </div>
        </form>
        )}
      </div>
    </>
  );
}
