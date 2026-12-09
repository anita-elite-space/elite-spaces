import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { TalentGig } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { applyGigAction, declineGigAction, withdrawGigAction } from '@/lib/actions';
import { ConductGate } from '@/components/ConductGate';
import { ReportLink } from '@/components/ReportLink';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, istDayTime, minutesLabel, paiseToRupeesInput, rupees, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

export const metadata: Metadata = { title: 'Gigs for you', robots: { index: false } };

const APP_STATUS: Record<string, { text: string; tone: string }> = {
  applied: { text: 'Applied', tone: 'badge-warn' },
  withdrawn: { text: 'Withdrawn', tone: '' },
  shortlisted: { text: 'Shortlisted ✓', tone: 'badge-ok' },
  not_selected: { text: 'Not selected this time', tone: '' },
  declined_safety: { text: 'Declined (safety): no penalty', tone: '' },
};

const eventDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default async function GigsForYouPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; conduct_error?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/gigs');
  const sp = await searchParams;
  const { eligible, items } = await api<{ eligible: boolean; items: TalentGig[] }>('/api/gigs');
  const openNow = items.filter((g) => g.status === 'open' && new Date(g.applyBy).getTime() > Date.now());

  return (
    <div className="container section stack" style={{ gap: 20, maxWidth: 960 }}>
      <Link href="/me/talent" className="faint">← My talent profile</Link>
      <h1 style={{ margin: 0 }}>📋 Gigs for you</h1>
      <p className="muted" style={{ margin: 0 }}>
        Events our team is booking talent for. Apply with your price; if you are shortlisted, our team contacts you.
        Customer details are shared only after a booking is confirmed.
      </p>
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}
      {eligible && !me.conductAccepted && <ConductGate returnTo="/me/gigs" error={sp.conduct_error} />}

      {!eligible ? (
        <div className="empty-state">
          <span aria-hidden>🔐</span>
          <p>Gigs are for verified talent with the ✅ ID Verified badge. Finish your profile and verification on <Link href="/me/talent">My talent profile</Link>.</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden>📭</span>
          <p>No gigs for you right now. We will show new ones here.</p>
        </div>
      ) : (
        items.map((g) => {
          const app = g.myApplication;
          const canApply = openNow.includes(g) && me.conductAccepted;
          const s = app ? APP_STATUS[app.status] : null;
          return (
            <article key={g.id} id={`gig-${g.id}`} className="card stack gig-card">
              <div className="row">
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{g.title}</h2>
                {s && <span className={`badge ${s.tone}`}>{s.text}</span>}
                <div className="spacer" />
                {canApply ? <span className="faint">Apply by {istDayTime(g.applyBy)}</span> : <span className="faint">Applications closed</span>}
              </div>
              <div className="row" style={{ gap: 6 }}>
                {g.categories.map((c) => <span key={c} className="city-pill">{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</span>)}
                <span className="city-pill">{EVENT_TYPE_EMOJI[g.eventType]} {EVENT_TYPE_LABELS[g.eventType]}</span>
                <span className="city-pill">📅 {eventDate(g.eventDate)}{g.eventTime ? `, ${g.eventTime}` : ''}</span>
                {g.durationMinutes && <span className="city-pill">⏱️ {minutesLabel(g.durationMinutes)}</span>}
                <span className="city-pill">📍 {g.area ? `${g.area}, ` : ''}{g.city}</span>
                {g.guests && <span className="city-pill">👥 {g.guests} guests</span>}
                {g.involvesMinors && <span className="city-pill">👶 Event with children</span>}
              </div>
              {g.requirements && <p className="muted pre-line" style={{ margin: 0 }}>{g.requirements}</p>}

              {app && app.status !== 'withdrawn' && (
                <p style={{ margin: 0 }}>Your price: <strong>{rupees(app.pricePaise)}</strong>{app.available ? ' · available on this date' : ''}</p>
              )}

              {canApply && (
                <form action={applyGigAction} className="stack apply-form">
                  <input type="hidden" name="gigId" value={g.id} />
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`price-${g.id}`}>Your price for this event (₹)</label>
                      <input id={`price-${g.id}`} name="price" required inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={app ? paiseToRupeesInput(app.pricePaise) : ''} placeholder="25000" />
                    </div>
                    <label className="check" style={{ alignSelf: 'end' }}>
                      <input type="checkbox" name="available" defaultChecked={app?.available ?? true} /> I am available on this date
                    </label>
                    <div className="field span-2">
                      <label htmlFor={`msg-${g.id}`}>Short message (optional, no contact details)</label>
                      <input id={`msg-${g.id}`} name="message" maxLength={1000} defaultValue={app?.message ?? ''} placeholder="e.g. I have done 40+ sangeets with family groups" />
                    </div>
                  </div>
                  <div className="row">
                    <button className="btn btn-gradient" type="submit">{app && app.status === 'applied' ? 'Update my application' : 'Apply'}</button>
                  </div>
                </form>
              )}
              {app && (app.status === 'applied' || app.status === 'shortlisted') && (
                <details className="decline-box">
                  <summary>🛑 Decline for safety</summary>
                  <form action={declineGigAction} className="stack" style={{ gap: 8, marginTop: 8 }}>
                    <input type="hidden" name="gigId" value={g.id} />
                    <p className="faint" style={{ margin: 0 }}>
                      You can decline any gig where you feel unsafe, at any time, with no penalty. Our safety team will follow up with you.
                    </p>
                    <input name="reason" required minLength={3} maxLength={500} placeholder="Why do you feel unsafe? (only our safety team sees this)" />
                    <div><button className="btn btn-danger btn-small" type="submit">Decline this gig</button></div>
                  </form>
                </details>
              )}
              <ReportLink type="gig" id={g.id} label={g.title} text="🚩 Report this gig" />
              {canApply && app?.status === 'applied' && (
                <form action={withdrawGigAction}>
                  <input type="hidden" name="gigId" value={g.id} />
                  <button className="linklike" type="submit">Withdraw my application</button>
                </form>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
