import Link from 'next/link';
import { BOOKING_STATUSES, type AdminBooking } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { istDate, istTime, rupees, STATUS_LABELS } from '@/lib/format';

export const metadata = { title: 'Bookings' };

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/bookings', 'payments.manage');
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 40);
  const status = (BOOKING_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const { items } = await api<{ items: AdminBooking[] }>(`/api/admin/bookings?${params}`);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">💳 Bookings</h1>
          <p className="page-sub">Find a booking by its code (ES-XXXXXX) or the customer’s phone. Payments are confirmed only by Razorpay’s webhook.</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="filter-bar" method="get">
        <div className="field">
          <label htmlFor="q">Booking code or phone</label>
          <input id="q" name="q" defaultValue={q} placeholder="ES-4K7P2A or 98765 43210" />
        </div>
        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ''}>
            <option value="">Any</option>
            {BOOKING_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </div>
        <button className="btn" type="submit">Search</button>
      </form>
      {items.length === 0 ? (
        <div className="card muted">No bookings found.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Booking</th><th>When</th><th>Customer</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={`/admin/bookings/${b.id}`} className="strong-link">{b.code}</Link>
                    <div className="faint">{b.spaceName}</div>
                  </td>
                  <td>{istDate(b.startsAt)}<div className="faint">{istTime(b.startsAt)}–{istTime(b.endsAt)}</div></td>
                  <td>{b.customer.name ?? '—'}<div className="faint">{b.customer.phone}</div></td>
                  <td>{rupees(b.amountPaise)}<div className="faint">{b.payment?.status === 'paid' || b.payment?.status === 'refunded' ? `Paid${b.payment.method ? ` · ${b.payment.method}` : ''}` : 'Not paid'}</div></td>
                  <td><StatusBadge status={b.status} />{b.refund && <div className="faint">Refund {rupees(b.refund.amountPaise)} · {b.refund.status}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
