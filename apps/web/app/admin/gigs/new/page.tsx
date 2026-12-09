import Link from 'next/link';
import { CITIES, ENQUIRY_EVENT_TYPES, TALENT_CATEGORIES, type AdminMatchRequest } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { createGigAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, minutesLabel, paiseToRupeesInput, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

export const metadata = { title: 'Post a gig' };

const DURATIONS = [60, 90, 120, 180, 240, 360, 480];
/** "YYYY-MM-DDTHH:MM" in India time, N hours from now (for the datetime-local default). */
const istLocal = (hours: number) => new Date(Date.now() + 330 * 60_000 + hours * 3_600_000).toISOString().slice(0, 16);

export default async function NewGigPage({ searchParams }: { searchParams: Promise<FlashMessage & { match?: string }> }) {
  await requirePagePermission('/admin/gigs/new', 'talent.manage');
  const sp = await searchParams;
  const match = sp.match && /^\d{1,15}$/.test(sp.match)
    ? await api<AdminMatchRequest>(`/api/admin/matches/${sp.match}`).catch(() => null)
    : null;
  const money = (p: number | null | undefined) => (p == null ? '' : paiseToRupeesInput(p));
  const title = match
    ? `${match.categories.map((c) => TALENT_CATEGORY_LABELS[c]).join(' + ')} for a ${EVENT_TYPE_LABELS[match.eventType].toLowerCase()}${match.guests ? ` (${match.guests} guests)` : ''}`
    : '';

  return (
    <div className="stack">
      <Link href="/admin/gigs" className="faint">← All gigs</Link>
      <h1 className="admin-title">Post a gig</h1>
      {match && <div className="alert alert-ok">Filled in from match request #{match.id}. Selected talent will go straight into that customer’s shortlist.</div>}
      <Flash {...sp} />

      <form action={createGigAction} className="card stack">
        {match && <input type="hidden" name="matchRequestId" value={match.id} />}
        <div className="field">
          <label htmlFor="title">Title (what talent see first)</label>
          <input id="title" name="title" required minLength={5} maxLength={160} defaultValue={title} placeholder="Sangeet choreographer for 150 guests" />
        </div>
        <fieldset className="plain-fieldset">
          <label>Talent wanted</label>
          <div className="row">
            {TALENT_CATEGORIES.filter((c) => c !== 'other').map((c) => (
              <label key={c} className="check">
                <input type="checkbox" name="categories" value={c} defaultChecked={match ? match.categories.includes(c) : c === 'choreographer'} />
                <span>{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="eventType">Event</label>
            <select id="eventType" name="eventType" defaultValue={match?.eventType ?? 'wedding'}>
              {ENQUIRY_EVENT_TYPES.map((e) => <option key={e} value={e}>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="eventDate">Date</label>
            <input id="eventDate" name="eventDate" type="date" required defaultValue={match?.eventDate ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="eventTime">Start time</label>
            <input id="eventTime" name="eventTime" type="time" defaultValue={match?.eventTime ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="durationMinutes">Duration</label>
            <select id="durationMinutes" name="durationMinutes" defaultValue={match?.durationMinutes ? String(match.durationMinutes) : ''}>
              <option value="">Not sure yet</option>
              {DURATIONS.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="city">City</label>
            <select id="city" name="city" defaultValue={match?.city ?? 'Pune'}>
              {CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="area">Area (never the exact address)</label>
            <input id="area" name="area" maxLength={120} placeholder="e.g. Baner" />
          </div>
          <div className="field">
            <label htmlFor="guests">Guests</label>
            <input id="guests" name="guests" type="number" min={1} max={100000} defaultValue={match?.guests ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="applyBy">Apply by (India time)</label>
            <input id="applyBy" name="applyBy" type="datetime-local" required defaultValue={istLocal(24)} />
          </div>
          <div className="field">
            <label htmlFor="budgetMin">Budget from (₹) 🔒 admin only</label>
            <input id="budgetMin" name="budgetMin" inputMode="decimal" defaultValue={money(match?.budgetMinPaise)} />
          </div>
          <div className="field">
            <label htmlFor="budgetMax">Budget up to (₹) 🔒 admin only</label>
            <input id="budgetMax" name="budgetMax" inputMode="decimal" defaultValue={money(match?.budgetMaxPaise)} />
          </div>
          <div className="field span-2">
            <label htmlFor="requirements">Requirements (shown to talent, no customer details)</label>
            <textarea
              id="requirements"
              name="requirements"
              rows={4}
              maxLength={2000}
              defaultValue={match ? [match.style && `Style: ${match.style}`, match.mood && `Mood: ${match.mood}`].filter(Boolean).join('\n') : ''}
              placeholder="Style, rehearsals, songs, dress code…"
            />
          </div>
        </div>
        <label className="check"><input type="checkbox" name="involvesMinors" defaultChecked={match?.involvesMinors} /> <span>This event involves children (under 18): only 🛡️ police-verified talent will see it</span></label>
        <p className="faint" style={{ margin: 0 }}>Talent never see the budget or who the customer is.</p>
        <label className="check"><input type="checkbox" name="publish" defaultChecked /> Post now to matching verified talent (untick to save as a draft)</label>
        <div><button className="btn btn-gradient" type="submit">Save gig</button></div>
      </form>
    </div>
  );
}
