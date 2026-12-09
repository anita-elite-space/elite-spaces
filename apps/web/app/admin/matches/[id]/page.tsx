import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MATCH_SHORTLIST_MAX, TALENT_CATEGORIES, type AdminMatchRequest, type Paginated, type TalentSummary } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { closeMatchAction, sendShortlistAction } from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import {
  BADGE_ICONS,
  BADGE_LABELS,
  EVENT_TYPE_EMOJI,
  EVENT_TYPE_LABELS,
  istDayTime,
  minutesLabel,
  rupees,
  TALENT_CATEGORY_EMOJI,
  TALENT_CATEGORY_LABELS,
  talentDisplayName,
} from '@/lib/format';

export const metadata = { title: 'Match request' };

type Query = FlashMessage & { q?: string; category?: string };

export default async function MatchRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/matches/${id}`, 'talent.manage');
  const sp = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();

  let r: AdminMatchRequest;
  try {
    r = await api<AdminMatchRequest>(`/api/admin/matches/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const open = r.status === 'new' || r.status === 'more_requested' || r.status === 'shortlisted';

  // Candidates: public talents, by default of the first requested category.
  const category = (TALENT_CATEGORIES as readonly string[]).includes(sp.category ?? '') ? sp.category! : r.categories[0];
  const params2 = new URLSearchParams({ pageSize: '30' });
  if (category) params2.set('category', category);
  if (r.eventType !== 'other') params2.set('eventType', r.eventType);
  if (sp.q) params2.set('q', sp.q.slice(0, 100));
  const found = await api<Paginated<TalentSummary>>(`/api/talent?${params2}`, { auth: false }).catch(() => ({ items: [] as TalentSummary[] }));
  // Without the event filter too, in case nobody listed this event type.
  const broader = found.items.length === 0 && !sp.q
    ? await api<Paginated<TalentSummary>>(`/api/talent?${new URLSearchParams({ pageSize: '30', ...(category ? { category } : {}) })}`, { auth: false }).catch(() => ({ items: [] as TalentSummary[] }))
    : null;
  const candidates = broader?.items ?? found.items;
  const current = new Map(r.shortlistAdmin.map((s) => [s.talentId, s]));
  const extraCurrent = r.shortlistAdmin.filter((s) => !candidates.some((c) => c.id === s.talentId));

  return (
    <div className="stack">
      <Link href="/admin/matches" className="faint">← All match requests</Link>
      <div className="row">
        <h1 className="admin-title">Request #{r.id}</h1>
        {(r.status === 'new' || r.status === 'more_requested') && (
          <span className={`badge ${r.overdue ? 'badge-bad' : 'badge-warn'}`}>{r.overdue ? '⚠️ Overdue: was due' : 'Respond by'} {istDayTime(r.dueAt)}</span>
        )}
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <section className="card stack">
        <div className="row">
          <h2 style={{ margin: 0 }}>The brief</h2>
          <div className="spacer" />
          <strong>{r.customer.name ?? 'Customer'}</strong>
          <a href={`tel:${r.customer.phone}`} className="strong-link">📞 {r.customer.phone}</a>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {r.categories.map((c) => <span key={c} className="city-pill">{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</span>)}
          <span className="city-pill">{EVENT_TYPE_EMOJI[r.eventType]} {EVENT_TYPE_LABELS[r.eventType]}</span>
          <span className="city-pill">📅 {r.eventDate}{r.eventTime ? `, ${r.eventTime}` : ''}</span>
          {r.durationMinutes && <span className="city-pill">⏱️ {minutesLabel(r.durationMinutes)}</span>}
          <span className="city-pill">📍 {r.venue ? `${r.venue}, ` : ''}{r.city}</span>
          {r.guests && <span className="city-pill">👥 {r.guests}</span>}
          {r.involvesMinors && <span className="city-pill">👶 With children · 🛡️ police-verified only</span>}
          {(r.budgetMinPaise != null || r.budgetMaxPaise != null) && (
            <span className="city-pill">💰 {r.budgetMinPaise != null ? rupees(r.budgetMinPaise) : '…'} – {r.budgetMaxPaise != null ? rupees(r.budgetMaxPaise) : '…'}</span>
          )}
        </div>
        {r.style && <p style={{ margin: 0 }}><strong>Style:</strong> {r.style}</p>}
        {r.mood && <p style={{ margin: 0 }}><strong>Mood:</strong> {r.mood}</p>}
        {r.notes && <blockquote className="enquiry-message">“{r.notes}”</blockquote>}
        {r.customerComment && <div className="alert alert-warn">Customer asked for other options: “{r.customerComment}”</div>}
        {r.adminNote && <div className="alert alert-warn">Closed: {r.adminNote}</div>}
      </section>

      {open ? (
        <>
          <form className="filter-bar" method="get">
            <div className="field">
              <label htmlFor="category">Talent type</label>
              <select id="category" name="category" defaultValue={category}>
                {TALENT_CATEGORIES.map((c) => <option key={c} value={c}>{TALENT_CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="q">Search</label>
              <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Name, style or language" />
            </div>
            <button className="btn btn-ghost" type="submit">Find talent</button>
          </form>

          <form action={sendShortlistAction} className="card stack">
            <input type="hidden" name="id" value={r.id} />
            <h2 style={{ margin: 0 }}>Build the shortlist (up to {MATCH_SHORTLIST_MAX})</h2>
            <p className="faint" style={{ margin: 0 }}>
              Only verified talents visible to customers are listed. Call them to confirm the date, then tick “Available”.
              {broader ? ' Nobody listed this event type, so all talents of this type are shown.' : ''}
            </p>
            {extraCurrent.map((s) => (
              <div key={s.talentId} className="candidate">
                <label className="check"><input type="checkbox" name="pick" value={s.talentId} defaultChecked /> <strong>{s.displayName}</strong> <span className="faint">(on the current shortlist)</span></label>
                <input name={`note_${s.talentId}`} defaultValue={s.note ?? ''} maxLength={300} placeholder="Note for the customer" />
                <label className="check"><input type="checkbox" name={`avail_${s.talentId}`} defaultChecked={s.availabilityConfirmed} /> Available</label>
              </div>
            ))}
            {candidates.length === 0 && extraCurrent.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No matching talents. Try another type or search.</p>
            ) : (
              candidates.map((t) => {
                const cur = current.get(t.id);
                return (
                  <div key={t.id} className="candidate">
                    <label className="check">
                      <input type="checkbox" name="pick" value={t.id} defaultChecked={Boolean(cur)} />
                      <span>
                        <strong>{talentDisplayName(t)}</strong>{' '}
                        <span className={`tier tier-${t.badge}`}>{BADGE_ICONS[t.badge]} {BADGE_LABELS[t.badge]}</span>
                        <span className="faint perm-help">
                          {TALENT_CATEGORY_EMOJI[t.category]} {t.headline} · {t.startingPricePaise != null ? `from ${rupees(t.startingPricePaise)}` : 'price on request'} ·{' '}
                          <Link href={`/talent/${t.slug}`} target="_blank">profile ↗</Link> · <Link href={`/admin/talent/${t.id}`} target="_blank">admin ↗</Link>
                        </span>
                      </span>
                    </label>
                    <input name={`note_${t.id}`} defaultValue={cur?.note ?? ''} maxLength={300} placeholder="Note for the customer, e.g. Sangeet specialist" />
                    <label className="check"><input type="checkbox" name={`avail_${t.id}`} defaultChecked={cur?.availabilityConfirmed} /> Available</label>
                  </div>
                );
              })
            )}
            <div><button className="btn btn-gradient" type="submit">{r.shortlistAdmin.length ? 'Update shortlist' : 'Send shortlist'} to the customer</button></div>
          </form>

          <div className="card row">
            <span className="muted" style={{ flex: 1, minWidth: 220 }}>Not sure who fits? Let talent come to you: post this brief as a gig and pick from the applications.</span>
            <Link href={`/admin/gigs/new?match=${r.id}`} className="btn btn-ghost">📋 Post as gig</Link>
          </div>

          <form action={closeMatchAction} className="card row">
            <input type="hidden" name="id" value={r.id} />
            <input name="reason" required minLength={3} maxLength={500} placeholder="No match? Reason shown to the customer" style={{ flex: 1, minWidth: 240 }} />
            <button className="btn btn-danger" type="submit">Close request</button>
          </form>
        </>
      ) : (
        r.shortlistAdmin.length > 0 && (
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Shortlist sent</h2>
            {r.shortlistAdmin.map((s) => (
              <div key={s.talentId} className="row">
                <Link href={`/admin/talent/${s.talentId}`} className="strong-link">{s.displayName}</Link>
                {r.pickedTalentId === s.talentId && <span className="badge badge-ok">✓ Picked: see Enquiries</span>}
                {s.note && <span className="faint">{s.note}</span>}
              </div>
            ))}
          </section>
        )
      )}
    </div>
  );
}
