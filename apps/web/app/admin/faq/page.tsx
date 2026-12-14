// FAQ insights (customer care): how often each FAQ answer was opened and whether it helped. Counts only.
import { FAQ_TOPICS } from '@elite/shared';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';

export const metadata = { title: 'FAQ insights' };

interface Row { id: string; topic: string; question: string; views: number; helpful: number; notHelpful: number }

export default async function FaqInsightsPage() {
  await requirePagePermission('/admin/faq', 'support.manage');
  const { items } = await api<{ items: Row[] }>('/api/admin/faq-stats');
  const topic = (id: string) => FAQ_TOPICS.find((t) => t.id === id)?.title ?? id;
  // Most-viewed first; answers people often find unhelpful stand out.
  const rows = [...items].sort((a, b) => b.views - a.views || b.notHelpful - a.notHelpful);
  return (
    <div className="stack">
      <h1 className="admin-title">FAQ insights</h1>
      <p className="muted" style={{ margin: 0 }}>
        How often each answer in the Help FAQ chat was opened, and whether it helped. Counts only: no names or numbers are
        kept. Answers with many “No” votes may need a better text (ask a developer to change it).
      </p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Question</th><th>Topic</th><th className="num">Opened</th><th className="num">Helped</th><th className="num">Did not help</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const answered = r.helpful + r.notHelpful;
              const weak = answered >= 3 && r.notHelpful / answered >= 0.5;
              return (
                <tr key={r.id}>
                  <td>{r.question}{weak && <span className="badge badge-warn" style={{ marginLeft: 6 }}>Needs a better answer</span>}</td>
                  <td>{topic(r.topic)}</td>
                  <td className="num">{r.views}</td>
                  <td className="num">{r.helpful}</td>
                  <td className="num">{r.notHelpful}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
