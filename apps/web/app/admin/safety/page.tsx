import Link from 'next/link';
import { INCIDENT_STATUSES, type AdminIncident } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { INCIDENT_CATEGORY_SHORT, istDayTime } from '@/lib/format';

export const metadata = { title: 'Safety' };

const STATUS: Record<string, { text: string; tone: string }> = {
  open: { text: 'Open', tone: 'badge-warn' }, investigating: { text: 'Investigating', tone: 'badge-bad' }, resolved: { text: 'Resolved', tone: 'badge-ok' },
};

export default async function SafetyPage({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/safety', 'safety.manage');
  const sp = await searchParams;
  const status = (INCIDENT_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const { items } = await api<{ items: AdminIncident[] }>(`/api/admin/incidents${status ? `?status=${status}` : ''}`);
  return (
    <div className="stack">
      <h1 className="admin-title">🛡️ Safety</h1>
      <p className="muted" style={{ margin: 0 }}>
        Reports from customers and talent. 🚨 Safety reports must be reviewed within 1 hour, others within 24 hours. Reporters are confidential:
        never tell the reported person who reported them.
      </p>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="chips">
        <Link href="/admin/safety" className={`chip ${!status ? 'chip-on' : ''}`}>All</Link>
        {INCIDENT_STATUSES.map((s) => (
          <Link key={s} href={`/admin/safety?status=${s}`} className={`chip ${status === s ? 'chip-on' : ''}`}>{STATUS[s].text}</Link>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="card muted">No reports {status ? `marked “${STATUS[status].text}”` : 'yet'}. 🎉</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Report</th><th>About</th><th>Review by</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={i.isSafety && i.status !== 'resolved' ? 'row-safety' : undefined}>
                  <td><Link href={`/admin/safety/${i.id}`} className="strong-link">#{i.id} · {INCIDENT_CATEGORY_SHORT[i.category]}</Link><div className="faint">{istDayTime(i.createdAt)}</div></td>
                  <td>{i.accusedTalent?.displayName ?? i.subjectLabel ?? 'General'}<div className="faint">{i.subjectType.replace('_', ' ')}</div></td>
                  <td>{i.status === 'resolved' ? <span className="faint">—</span> : <span className={i.overdue ? 'overdue' : ''}>{i.overdue ? '⚠️ Overdue · ' : ''}{istDayTime(i.dueAt)}</span>}</td>
                  <td><span className={`badge ${STATUS[i.status].tone}`}>{STATUS[i.status].text}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
