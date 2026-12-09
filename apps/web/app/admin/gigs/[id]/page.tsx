import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GIG_SELECT_MAX, type AdminGig } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { gigStatusAction, selectGigAction } from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { BADGE_ICONS, BADGE_LABELS, EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, GIG_STATUS_LABELS, istDayTime, minutesLabel, rupees, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

export const metadata = { title: 'Gig' };

const APP_LABELS: Record<string, { text: string; tone: string }> = {
  applied: { text: 'Applied', tone: 'badge-warn' },
  withdrawn: { text: 'Withdrawn', tone: '' },
  shortlisted: { text: 'Sent to customer', tone: 'badge-ok' },
  not_selected: { text: 'Not selected', tone: '' },
  declined_safety: { text: 'Declined (safety)', tone: 'badge-bad' },
};

export default async function GigPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/gigs/${id}`, 'talent.manage');
  const sp = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let g: AdminGig;
  try {
    g = await api<AdminGig>(`/api/admin/gigs/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const hidden = <input type="hidden" name="id" value={g.id} />;
  const statusButton = (action: 'open' | 'close' | 'cancel', label: string, cls: string) => (
    <form action={gigStatusAction}>
      {hidden}
      <input type="hidden" name="action" value={action} />
      <button className={cls} type="submit">{label}</button>
    </form>
  );
  const selectable = g.status === 'open' || g.status === 'closed';
  const current = g.applications.filter((a) => a.status !== 'withdrawn');

  return (
    <div className="stack">
      <Link href="/admin/gigs" className="faint">← All gigs</Link>
      <div className="row">
        <h1 className="admin-title">{g.title}</h1>
        <span className={`badge ${GIG_STATUS_LABELS[g.status].tone}`}>{GIG_STATUS_LABELS[g.status].text}</span>
      </div>
      <Flash {...sp} />

      <section className="card stack">
        <div className="row" style={{ gap: 6 }}>
          {g.categories.map((c) => <span key={c} className="city-pill">{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</span>)}
          <span className="city-pill">{EVENT_TYPE_EMOJI[g.eventType]} {EVENT_TYPE_LABELS[g.eventType]}</span>
          <span className="city-pill">📅 {g.eventDate}{g.eventTime ? `, ${g.eventTime}` : ''}</span>
          {g.durationMinutes && <span className="city-pill">⏱️ {minutesLabel(g.durationMinutes)}</span>}
          <span className="city-pill">📍 {g.area ? `${g.area}, ` : ''}{g.city}</span>
          {g.guests && <span className="city-pill">👥 {g.guests}</span>}
          {g.involvesMinors && <span className="city-pill">👶 With children · 🛡️ police-verified only</span>}
          {(g.budgetMinPaise != null || g.budgetMaxPaise != null) && (
            <span className="city-pill">🔒 Budget {g.budgetMinPaise != null ? rupees(g.budgetMinPaise) : '…'} – {g.budgetMaxPaise != null ? rupees(g.budgetMaxPaise) : '…'}</span>
          )}
        </div>
        {g.requirements && <p className="muted pre-line" style={{ margin: 0 }}>{g.requirements}</p>}
        <p className="faint" style={{ margin: 0 }}>
          Apply by {istDayTime(g.applyBy)}
          {g.matchRequestId && <> · 🎯 From <Link href={`/admin/matches/${g.matchRequestId}`}>match request #{g.matchRequestId}</Link>: selected talent go into that shortlist</>}
        </p>
        <div className="row">
          {(g.status === 'draft' || g.status === 'closed') && statusButton('open', g.status === 'draft' ? 'Post to talent' : 'Re-open applications', 'btn')}
          {g.status === 'open' && statusButton('close', 'Close applications', 'btn btn-ghost')}
          {(g.status === 'draft' || g.status === 'open' || g.status === 'closed') && statusButton('cancel', 'Cancel gig', 'btn btn-danger')}
        </div>
      </section>

      <form action={selectGigAction} className="card stack">
        {hidden}
        <h2 style={{ margin: 0 }}>Applications ({current.length})</h2>
        {g.applications.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No applications yet.</p>
        ) : (
          <>
            {selectable && <p className="faint" style={{ margin: 0 }}>Tick up to {GIG_SELECT_MAX}, add a note for the customer, then send. Cheapest first.</p>}
            {g.applications.map((a) => {
              const l = APP_LABELS[a.status];
              const pickable = selectable && a.status === 'applied' && a.talent.isPublic;
              return (
                <div key={a.id} className={`candidate ${a.status === 'withdrawn' ? 'row-off' : ''}`}>
                  <label className="check">
                    <input type="checkbox" name="pick" value={a.id} disabled={!pickable} />
                    <span>
                      <strong>{a.talent.displayName}</strong> <span className={`tier tier-${a.talent.badge}`}>{BADGE_ICONS[a.talent.badge]} {BADGE_LABELS[a.talent.badge]}</span>{' '}
                      <strong className="price">{rupees(a.pricePaise)}</strong> <span className={`badge ${l.tone}`}>{l.text}</span>
                      <span className="faint perm-help">
                        {a.available ? '✓ Available on the date' : 'Availability not confirmed'}
                        {a.message ? ` · “${a.message}”` : ''} · <Link href={`/talent/${a.talent.slug}`} target="_blank">profile ↗</Link> ·{' '}
                        <Link href={`/admin/talent/${a.talent.id}`} target="_blank">admin ↗</Link>
                        {!a.talent.isPublic ? ' · not visible to customers now' : ''}
                      </span>
                    </span>
                  </label>
                  {pickable ? <input name={`note_${a.id}`} maxLength={300} placeholder="Note for the customer" /> : <span />}
                  <span />
                </div>
              );
            })}
            {selectable && current.some((a) => a.status === 'applied') && (
              <div><button className="btn btn-gradient" type="submit">Send selected to the customer</button></div>
            )}
          </>
        )}
      </form>
    </div>
  );
}
