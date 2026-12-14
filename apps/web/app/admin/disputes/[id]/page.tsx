import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DISPUTE_STRIKE_LIMIT, type AdminBookingDispute } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { DisputeDetails } from '@/components/DisputeDetails';
import { Flash } from '@/components/admin/Flash';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { decideDisputeAction } from '@/lib/admin-actions';
import { rupees } from '@/lib/format';

export const metadata = { title: 'Space report' };

export default async function AdminDisputePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/disputes/${id}`, 'disputes.manage');
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let d: AdminBookingDispute;
  try {
    d = await api<AdminBookingDispute>(`/api/admin/disputes/${id}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="stack">
      <BackButton href="/admin/disputes" label="Back to space reports" />
      <h1 className="admin-title">Space report #{d.id}</h1>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="muted" style={{ margin: 0 }}>
        Customer: <strong>{d.customer.name ?? 'No name'}</strong> (…{d.customer.phoneLast4}) · Owner: <Link href={`/admin/studios/${d.spaceId}`} className="strong-link">{d.owner.name ?? 'Owner'}</Link> ·
        Paid: <strong>{d.amountPaise ? rupees(d.amountPaise) : '—'}</strong> · <Link href={`/admin/bookings/${d.bookingId}`} className="strong-link">Open booking</Link>
      </p>
      {d.strikes > 0 && (
        <div className={`alert ${d.strikes >= DISPUTE_STRIKE_LIMIT - 1 ? 'alert-bad' : 'alert-warn'}`}>
          This space has {d.strikes} upheld report{d.strikes === 1 ? '' : 's'} in the last 90 days. At {DISPUTE_STRIKE_LIMIT} it is suspended automatically.
        </div>
      )}
      <section className="card stack"><DisputeDetails d={d} viewer="admin" /></section>
      {d.status === 'open' && (
        <form action={decideDisputeAction} className="card stack">
          <h2 style={{ margin: 0 }}>Decide</h2>
          <input type="hidden" name="id" value={d.id} />
          <label className="check"><input type="radio" name="decision" value="uphold" required /> <span><strong>Uphold:</strong> cancel the booking, full refund {d.amountPaise ? `(${rupees(d.amountPaise)})` : ''} to the customer, the owner gets nothing and pays Razorpay&apos;s fee</span></label>
          <label className="check"><input type="radio" name="decision" value="partial" /> <span><strong>Partly uphold:</strong> refund part of it; the owner is paid on the rest</span></label>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="refund">Partial refund (₹)</label>
            <input id="refund" name="refund" inputMode="decimal" placeholder="e.g. 200" />
          </div>
          <label className="check"><input type="radio" name="decision" value="reject" /> <span><strong>Reject:</strong> the booking stands and the owner is paid as normal</span></label>
          <div className="field">
            <label htmlFor="note">Reason (both the customer and the owner see it)</label>
            <textarea id="note" name="note" rows={2} required minLength={3} maxLength={500} placeholder="e.g. The photos show the floor was not cleaned." />
          </div>
          <div><button className="btn" type="submit">Save decision</button></div>
        </form>
      )}
    </div>
  );
}
