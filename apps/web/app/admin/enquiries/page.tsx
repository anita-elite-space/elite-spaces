import Link from 'next/link';
import { ENQUIRY_STATUSES, type TalentEnquiry } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { updateEnquiryAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { ENQUIRY_STATUS_LABELS, EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, istDateTime, minutesLabel, rupees, TALENT_CATEGORY_EMOJI } from '@/lib/format';

export const metadata = { title: 'Enquiries' };

const TONE: Record<string, string> = { new: 'badge-warn', contacted: 'badge-ok', closed: '', talent_declined: 'badge-bad' };

const eventDateLabel = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/enquiries', 'talent.manage');
  const sp = await searchParams;
  const status = (ENQUIRY_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const { items } = await api<{ items: TalentEnquiry[] }>(`/api/admin/enquiries${status ? `?status=${status}` : ''}`);

  return (
    <div className="stack">
      <h1 className="admin-title">Enquiries</h1>
      <p className="muted" style={{ margin: 0 }}>
        People who clicked “I’m interested” on a talent profile. Call them, connect them with the talent, then mark the enquiry as contacted or closed.
      </p>
      <Flash ok={sp.ok} error={sp.error} />

      <div className="chips">
        <Link href="/admin/enquiries" className={`chip ${!status ? 'chip-on' : ''}`}>All</Link>
        {ENQUIRY_STATUSES.map((s) => (
          <Link key={s} href={`/admin/enquiries?status=${s}`} className={`chip ${status === s ? 'chip-on' : ''}`}>
            {ENQUIRY_STATUS_LABELS[s]}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="card muted">No enquiries {status ? `marked “${ENQUIRY_STATUS_LABELS[status]}”` : 'yet'}.</div>
      ) : (
        items.map((e) => (
          <article key={e.id} className={`card stack enquiry-card enquiry-${e.status}`}>
            <div className="row">
              <span className={`badge ${TONE[e.status] ?? ''}`}>{ENQUIRY_STATUS_LABELS[e.status]}</span>
              <strong>{e.user.name ?? 'Someone'}</strong>
              <a href={`tel:${e.user.phone}`} className="strong-link">📞 {e.user.phone}</a>
              <span className="faint">is interested in</span>
              <Link href={`/admin/talent/${e.talent.id}`} className="strong-link">
                {TALENT_CATEGORY_EMOJI[e.talent.category]} {e.talent.displayName}
              </Link>
              <div className="spacer" />
              <span className="faint">{istDateTime(e.createdAt)}</span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <span className="city-pill">{EVENT_TYPE_EMOJI[e.eventType]} {EVENT_TYPE_LABELS[e.eventType]}</span>
              {e.eventDate && <span className="city-pill">📅 {eventDateLabel(e.eventDate)}{e.eventTime ? `, ${e.eventTime}` : ''}</span>}
              {e.durationMinutes && <span className="city-pill">⏱️ {minutesLabel(e.durationMinutes)}</span>}
              {e.city && <span className="city-pill">📍 {e.venue ? `${e.venue}, ` : ''}{e.city}</span>}
              {e.guests && <span className="city-pill">👥 {e.guests} guests</span>}
              {e.involvesMinors && <span className="city-pill">👶 With children</span>}
              {e.budgetPaise != null && <span className="city-pill">💰 Budget {rupees(e.budgetPaise)}</span>}
            </div>
            {e.message && <blockquote className="enquiry-message">“{e.message}”</blockquote>}
            <form action={updateEnquiryAction} className="row">
              <input type="hidden" name="id" value={e.id} />
              <input type="hidden" name="filter" value={status ?? ''} />
              <input name="adminNote" defaultValue={e.adminNote ?? ''} maxLength={500} placeholder="Note (required for “Talent declined (safety)”: the reason)" style={{ flex: 1, minWidth: 220 }} />
              <select name="status" defaultValue={e.status} style={{ width: 160 }} aria-label="Status">
                {ENQUIRY_STATUSES.map((s) => <option key={s} value={s}>{ENQUIRY_STATUS_LABELS[s]}</option>)}
              </select>
              <button className="btn btn-small" type="submit">Save</button>
            </form>
          </article>
        ))
      )}
    </div>
  );
}
