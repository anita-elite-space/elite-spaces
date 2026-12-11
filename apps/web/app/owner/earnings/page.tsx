import type { OwnerPayout } from '@elite/shared';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Earnings' };

const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function OwnerEarningsPage() {
  await requireOwnerPage('/owner/earnings');
  const { items } = await api<{ items: OwnerPayout[] }>('/api/owner/payouts');
  const paid = items.filter((p) => p.status === 'paid').reduce((s, p) => s + p.netPaise, 0);
  const pending = items.filter((p) => p.status === 'pending' && p.netPaise > 0).reduce((s, p) => s + p.netPaise, 0);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">💰 Earnings</h1>
          <p className="page-sub">Your weekly payouts from Elite Spaces (Monday to Sunday), paid by bank transfer. Commission and any Razorpay fees from declined requests are already taken off.</p>
        </div>
      </div>
      <div className="stat-grid">
        <div className="stat type-fitness"><span className="stat-icon" aria-hidden>✅</span><div className="stat-value">{rupees(paid)}</div><div className="stat-label">Paid to you</div></div>
        <div className="stat type-podcast"><span className="stat-icon" aria-hidden>⏳</span><div className="stat-value">{rupees(pending)}</div><div className="stat-label">On its way</div></div>
      </div>
      {items.length === 0 ? (
        <div className="empty-state"><span aria-hidden>💳</span><p>No payouts yet. Each Monday we work out the previous week’s payout for your completed bookings.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Week</th><th>Bookings</th><th>Your payout</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>{dayLabel(p.periodStart)} – {dayLabel(p.periodEnd)}</td>
                  <td>{p.bookingCount}</td>
                  <td><strong>{rupees(p.netPaise)}</strong></td>
                  <td>
                    {p.status === 'paid' ? (
                      <><span className="badge badge-ok">Paid</span><div className="faint">Ref {p.bankReference}</div></>
                    ) : p.netPaise > 0 ? <span className="badge badge-warn">Being paid</span> : <span className="badge badge-muted">Nothing to pay</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>Questions about a payout? Ask us in Help &amp; support.</p>
    </div>
  );
}
