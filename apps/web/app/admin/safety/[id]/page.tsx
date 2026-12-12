import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminIncident } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { incidentAction } from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { INCIDENT_CATEGORY_SHORT, istDayTime } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Incident' };

const EVENT_LABELS: Record<string, string> = {
  reported: 'Report received', note: 'Note', investigation_started: 'Investigation started (accused suspended)', resolved: 'Resolved',
};
const OUTCOMES = [
  { value: 'no_action', label: 'No action: lift the suspension' },
  { value: 'warning', label: 'Warning: lift the suspension and record a warning' },
  { value: 'permanent_ban', label: 'Permanent ban: block talent, deactivate account, hold payouts' },
];

export default async function IncidentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/safety/${id}`, 'safety.manage');
  const flash = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let i: AdminIncident;
  try {
    i = await api<AdminIncident>(`/api/admin/incidents/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const hidden = <input type="hidden" name="id" value={i.id} />;

  return (
    <div className="stack">
      <BackButton href="/admin/safety" label="Back to all reports" />
      <div className="row">
        <h1 className="admin-title">Report #{i.id}</h1>
        <span className={`badge ${i.isSafety ? 'badge-bad' : ''}`}>{INCIDENT_CATEGORY_SHORT[i.category]}</span>
        <span className="badge">{i.status === 'open' ? 'Open' : i.status === 'investigating' ? 'Investigating' : 'Resolved'}</span>
        {i.status !== 'resolved' && <span className={`badge ${i.overdue ? 'badge-bad' : 'badge-warn'}`}>{i.overdue ? 'Overdue: was due' : 'Review by'} {istDayTime(i.dueAt)}</span>}
      </div>
      <Flash {...flash} />

      <div className="two-col">
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Reported</h2>
          {i.accusedTalent && (
            <p style={{ margin: 0 }}>
              <Link href={`/admin/talent/${i.accusedTalent.id}`} className="strong-link">{i.accusedTalent.displayName}</Link>{' '}
              <span className="faint">({i.accusedTalent.legalName}) · profile {i.accusedTalent.status}</span>
            </p>
          )}
          {i.accusedUser && (
            <p style={{ margin: 0 }}>
              {i.accusedUser.name ?? 'No name'} · <a href={`tel:${i.accusedUser.phone}`} className="strong-link">{i.accusedUser.phone}</a>{' '}
              {i.accusedUser.banned ? <span className="badge badge-bad">Banned</span> : i.accusedUser.suspended ? <span className="badge badge-bad">Suspended</span> : null}
            </p>
          )}
          {!i.accusedTalent && !i.accusedUser && <p className="muted" style={{ margin: 0 }}>{i.subjectLabel ?? 'General report'} (no specific person)</p>}
        </section>
        <section className="card stack confidential">
          <h2 style={{ margin: 0 }}>Reporter (confidential)</h2>
          <p style={{ margin: 0 }}>
            {i.reporter.name ?? 'No name'} · <a href={`tel:${i.reporter.phone}`} className="strong-link">{i.reporter.phone}</a>
          </p>
          <p className="faint" style={{ margin: 0 }}>Never reveal the reporter to the reported person.</p>
        </section>
      </div>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>What happened</h2>
        <p className="pre-line" style={{ margin: 0 }}>{i.description}</p>
        {i.files.length > 0 && (
          <div className="kyc-media-row">
            {i.files.map((f) => (
              <a key={f.id} href={`/admin/incident-files/${f.id}`} target="_blank" rel="noopener noreferrer" className="kyc-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/admin/incident-files/${f.id}`} alt="Evidence" loading="lazy" />
              </a>
            ))}
          </div>
        )}
        <p className="faint" style={{ margin: 0 }}>Opening evidence is recorded in the audit log.</p>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Timeline</h2>
        <ol className="timeline">
          {i.events.map((e) => (
            <li key={e.id}>
              <strong>{EVENT_LABELS[e.kind]}</strong> <span className="faint">· {istDayTime(e.createdAt)}{e.actor ? ` · ${e.actor}` : ''}</span>
              {e.note && <div className="pre-line">{e.note}</div>}
            </li>
          ))}
        </ol>
      </section>

      {i.status !== 'resolved' && (
        <>
          {i.status === 'open' && (
            <form action={incidentAction} className="card stack danger-card">
              {hidden}
              <input type="hidden" name="action" value="investigate" />
              <h2 style={{ margin: 0 }}>Start investigation</h2>
              <p className="muted" style={{ margin: 0 }}>
                The reported talent is hidden from customers and their account is signed out and suspended at once, as our safety rules require.
              </p>
              <textarea name="note" required minLength={3} maxLength={2000} rows={2} placeholder="Why, and what you will do next (e.g. called the reporter)" />
              <div><button className="btn btn-danger" type="submit">Start investigation and suspend</button></div>
            </form>
          )}
          <form action={incidentAction} className="card stack">
            {hidden}
            <input type="hidden" name="action" value="note" />
            <h2 style={{ margin: 0 }}>Add a note</h2>
            <textarea name="note" required minLength={3} maxLength={2000} rows={2} placeholder="Calls made, evidence received, statements…" />
            <div><button className="btn btn-ghost" type="submit">Add note</button></div>
          </form>
          <form action={incidentAction} className="card stack">
            {hidden}
            <input type="hidden" name="action" value="resolve" />
            <h2 style={{ margin: 0 }}>Resolve</h2>
            <div className="stack" style={{ gap: 6 }}>
              {OUTCOMES.map((o) => (
                <label key={o.value} className="check"><input type="radio" name="outcome" value={o.value} required /> <span>{o.label}</span></label>
              ))}
            </div>
            <label className="check"><input type="checkbox" name="policeReferred" /> <span>Referred to the police</span></label>
            <textarea name="note" required minLength={3} maxLength={2000} rows={2} placeholder="Decision and reasons (recorded)" />
            <div><button className="btn" type="submit">Resolve report</button></div>
          </form>
        </>
      )}
      {i.status === 'resolved' && (
        <div className="alert alert-ok">
          Resolved {i.resolvedAt ? istDayTime(i.resolvedAt) : ''}: {OUTCOMES.find((o) => o.value === i.outcome)?.label ?? i.outcome}
          {i.policeReferred ? ' · referred to police' : ''}
        </div>
      )}
    </div>
  );
}
