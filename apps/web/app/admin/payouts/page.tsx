import Link from 'next/link';
import type { AdminPayout } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { calculatePayoutsAction, markPayoutPaidAction } from '@/lib/admin-actions';
import { rupees } from '@/lib/format';

export const metadata = { title: 'Payouts' };

const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export default async function AdminPayoutsPage({ searchParams }: { searchParams: Promise<{ week?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/payouts', 'payments.manage');
  const sp = await searchParams;
  const q = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? `?week=${sp.week}` : '';
  const { week, weeks, items } = await api<{ week: string; weeks: string[]; items: AdminPayout[] }>(`/api/admin/payouts${q}`);
  const total = items.filter((p) => p.status === 'pending' && p.netPaise > 0).reduce((s, p) => s + p.netPaise, 0);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">Payouts</h1>
          <p className="page-sub">Weekly payouts to space owners (Monday–Sunday, India time). Net = paid by customers − 15% commission − Razorpay fees charged to the space. Calculated automatically every Monday at 8 am.</p>
        </div>
        <div className="page-actions">
          <a href={`/admin/payouts/export?week=${week}`} className="btn btn-ghost">CSV for bank transfers</a>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="row">
        <Link href={`/admin/payouts?week=${addDays(week, -7)}`} className="btn btn-ghost btn-small" aria-label="Previous week">←</Link>
        <strong>{dayLabel(week)} – {dayLabel(addDays(week, 6))}</strong>
        <Link href={`/admin/payouts?week=${addDays(week, 7)}`} className="btn btn-ghost btn-small" aria-label="Next week">→</Link>
        <div className="spacer" />
        <form action={calculatePayoutsAction}>
          <input type="hidden" name="week" value={week} />
          <button className="btn btn-small" type="submit">↻ Calculate this week</button>
        </form>
      </div>
      {weeks.length > 0 && (
        <nav className="chips" aria-label="Weeks with payouts">
          {weeks.slice(0, 8).map((w) => <Link key={w} href={`/admin/payouts?week=${w}`} className={`chip chip-event ${w === week ? 'chip-on' : ''}`}>{dayLabel(w)}</Link>)}
        </nav>
      )}
      {items.length === 0 ? (
        <div className="card muted">No payouts for this week yet. Press “Calculate this week” once the week has ended.</div>
      ) : (
        <>
          <p className="faint" style={{ margin: 0 }}>Still to pay this week: <strong>{rupees(total)}</strong></p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Owner</th><th>Bookings</th><th>Gross</th><th>Commission</th><th>Fees</th><th>Damage comp.</th><th>Net payout</th><th>Status</th></tr></thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}>
                    <td>{p.owner.name ?? '—'}<div className="faint">{p.owner.phone}</div></td>
                    <td>{p.bookingCount}</td>
                    <td>{rupees(p.grossPaise)}</td>
                    <td>− {rupees(p.commissionPaise)}</td>
                    <td>{p.feesPaise > 0 ? `− ${rupees(p.feesPaise)}` : '—'}</td>
                    <td>{p.damagePaise > 0 ? `+ ${rupees(p.damagePaise)}` : '—'}</td>
                    <td><strong>{rupees(p.netPaise)}</strong></td>
                    <td>
                      {p.status === 'paid' ? (
                        <><span className="badge badge-ok">Paid</span><div className="faint">{p.bankReference}</div></>
                      ) : p.netPaise <= 0 ? (
                        <span className="badge badge-muted">Nothing to pay</span>
                      ) : (
                        <form action={markPayoutPaidAction} className="inline-form">
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="week" value={week} />
                          <input name="reference" required minLength={4} maxLength={80} placeholder="Bank reference (UTR)" aria-label="Bank reference" />
                          <button className="btn btn-small" type="submit">Mark paid</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="faint" style={{ margin: 0 }}>Owners see only their net payout and booking count, never the customer price. Bank details are kept offline during the pilot.</p>
    </div>
  );
}
