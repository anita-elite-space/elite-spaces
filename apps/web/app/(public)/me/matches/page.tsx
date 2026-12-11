import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { MatchRequest } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { cancelMatchAction, moreMatchAction, pickMatchAction } from '@/lib/actions';
import {
  EVENT_TYPE_EMOJI,
  EVENT_TYPE_LABELS,
  istDayTime,
  MATCH_STATUS_LABELS,
  rupees,
  TALENT_CATEGORY_EMOJI,
  TALENT_CATEGORY_LABELS,
} from '@/lib/format';
import { TalentCard } from '@/components/TalentCard';
import { ReportLink } from '@/components/ReportLink';

export const metadata: Metadata = { title: 'My match requests', robots: { index: false } };

const eventDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default async function MyMatchesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/matches');
  const sp = await searchParams;
  const { items } = await api<{ items: MatchRequest[] }>('/api/matches');

  return (
    <div className="container section stack" style={{ gap: 20, maxWidth: 1000 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title">🎯 My match requests</h1>
          <p className="page-sub">Tell us about your event and our team shortlists up to 3 verified talents for you.</p>
        </div>
        <div className="page-actions"><Link href="/talent/match" className="btn btn-gradient">+ New request</Link></div>
      </div>
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}

      {items.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden>🎯</span>
          <p>No requests yet. Tell us about your event and we will find the right talent for you.</p>
        </div>
      ) : (
        items.map((r) => {
          const status = MATCH_STATUS_LABELS[r.status] ?? { text: r.status, tone: '' };
          const waiting = r.status === 'new' || r.status === 'more_requested';
          const open = waiting || r.status === 'shortlisted';
          return (
            <article key={r.id} className={`card stack match-card match-${r.status}`}>
              <div className="row">
                <strong>{EVENT_TYPE_EMOJI[r.eventType]} {EVENT_TYPE_LABELS[r.eventType]} · {eventDate(r.eventDate)}{r.eventTime ? `, ${r.eventTime}` : ''}</strong>
                <span className={`badge ${status.tone}`}>{status.text}</span>
                <div className="spacer" />
                <span className="faint">Request #{r.id}</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {r.categories.map((c) => <span key={c} className="city-pill">{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</span>)}
                <span className="city-pill">📍 {r.venue ? `${r.venue}, ` : ''}{r.city}</span>
                {r.guests && <span className="city-pill">👥 {r.guests}</span>}
                {r.involvesMinors && <span className="city-pill">👶 With children · 🛡️ police-verified talent only</span>}
                {(r.budgetMinPaise != null || r.budgetMaxPaise != null) && (
                  <span className="city-pill">
                    💰 {r.budgetMinPaise != null ? rupees(r.budgetMinPaise) : ''}{r.budgetMinPaise != null && r.budgetMaxPaise != null ? ' – ' : ''}
                    {r.budgetMaxPaise != null ? rupees(r.budgetMaxPaise) : ''}
                  </span>
                )}
              </div>

              {waiting && (
                <p className="muted" style={{ margin: 0 }}>
                  ⏳ Our team is handpicking talents for you. Your shortlist will be ready by <strong>{istDayTime(r.dueAt)}</strong>.
                </p>
              )}
              {r.status === 'closed' && r.adminNote && <div className="alert alert-warn">Message from our team: {r.adminNote}</div>}

              {r.shortlist.length > 0 && (r.status === 'shortlisted' || r.status === 'picked') && (
                <div className="shortlist-grid">
                  {r.shortlist.map((p, i) => (
                    <div key={i} className={`shortlist-item ${r.pickedTalentId === p.talent?.id ? 'is-picked' : ''}`}>
                      {p.talent ? <TalentCard talent={p.talent} /> : <div className="card muted">This talent is no longer available.</div>}
                      {p.note && <p className="shortlist-note">💬 {p.note}</p>}
                      {p.availabilityConfirmed && <span className="badge badge-ok">✓ Available on your date</span>}
                      {r.status === 'shortlisted' && p.talent && (
                        <form action={pickMatchAction}>
                          <input type="hidden" name="matchId" value={r.id} />
                          <input type="hidden" name="talentId" value={p.talent.id} />
                          <button className="btn btn-gradient" type="submit" style={{ width: '100%' }}>Choose {p.talent.stageName ?? p.talent.firstName}</button>
                        </form>
                      )}
                      {r.pickedTalentId === p.talent?.id && <span className="badge badge-ok">✓ Your choice. Our team will call you with a quote.</span>}
                    </div>
                  ))}
                </div>
              )}

              {r.status === 'shortlisted' && (
                <form action={moreMatchAction} className="row">
                  <input type="hidden" name="matchId" value={r.id} />
                  <input name="comment" required minLength={3} maxLength={500} placeholder="None of these? Tell us what to change…" style={{ flex: 1, minWidth: 240 }} />
                  <button className="btn btn-ghost" type="submit">Show me other options</button>
                </form>
              )}
              <ReportLink type="match_request" id={r.id} label={`Match request #${r.id}`} />
              {open && (
                <form action={cancelMatchAction}>
                  <input type="hidden" name="matchId" value={r.id} />
                  <button className="linklike" type="submit">Cancel this request</button>
                </form>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
