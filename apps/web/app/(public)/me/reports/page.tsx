import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { MyReport } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { istDayTime } from '@/lib/format';

export const metadata: Metadata = { title: 'My reports', robots: { index: false } };

const STATUS: Record<string, { text: string; tone: string }> = {
  received: { text: 'Received', tone: 'badge-warn' },
  under_review: { text: 'Under review', tone: 'badge-warn' },
  resolved: { text: 'Resolved', tone: 'badge-ok' },
};
const CATEGORY: Record<string, string> = {
  safety: '🚨 Safety', misconduct: 'Misconduct', fake_profile: 'Fake profile or content', off_platform: 'Off-platform contact',
  payment_fraud: 'Payment or fraud', other: 'Other',
};

export default async function MyReportsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  if (!(await getMe())) redirect('/signin?next=/me/reports');
  const { ok } = await searchParams;
  const { items } = await api<{ items: MyReport[] }>('/api/reports/mine');
  return (
    <div className="container section stack" style={{ gap: 18, maxWidth: 820 }}>
      <div className="page-head">
        <div>
          <h1 className="page-title">🚩 My reports</h1>
          <p className="page-sub">Problems you reported to our safety team. Your identity always stays confidential.</p>
        </div>
        <div className="page-actions"><Link href="/report" className="btn btn-ghost">Report a problem</Link></div>
      </div>
      {ok && (
        <div className="alert alert-ok" role="status">
          Thank you. Your report was received and our safety team will review it. Your identity stays confidential.
        </div>
      )}
      {items.length === 0 ? (
        <div className="empty-state"><span aria-hidden>🛡️</span><p>You have not reported anything.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Report</th><th>About</th><th>Sent</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>#{r.id} · {CATEGORY[r.category]}</td>
                  <td>{r.subjectLabel ?? '—'}</td>
                  <td>{istDayTime(r.createdAt)}</td>
                  <td><span className={`badge ${STATUS[r.status].tone}`}>{STATUS[r.status].text}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>For privacy, we do not share what action was taken about another person.</p>
    </div>
  );
}
