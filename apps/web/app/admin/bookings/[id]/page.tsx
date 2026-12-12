import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminBooking } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { StatusBadge } from '@/components/StatusBadge';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { adminCancelBookingAction } from '@/lib/admin-actions';
import { istDate, istDateTime, istTime, minutesLabel, rupees } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Booking' };

const FEE_TO: Record<string, string> = { customer: 'taken off the refund', owner: 'charged to the space’s payout' };

export default async function AdminBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/bookings/${id}`, 'payments.manage');
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  let b: AdminBooking;
  try {
    b = await api<AdminBooking>(`/api/admin/bookings/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const paid = b.payment?.status === 'paid';
  const cancellable = ['held', 'awaiting_owner', 'confirmed'].includes(b.status);
  const fee = b.payment?.feePaise ?? 0;

  return (
    <div className="stack">
      <BackButton href="/admin/bookings" label="Back to bookings" />
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="admin-title">{b.code}</h1>
            <StatusBadge status={b.status} />
          </div>
          <p className="page-sub">{b.spaceName} · {istDate(b.startsAt)}, {istTime(b.startsAt)}–{istTime(b.endsAt)} ({minutesLabel(b.durationMinutes)})</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="two-col">
        <section className="card stack">
          <h2 className="card-title">Customer and space</h2>
          <div>{b.customer.name ?? 'No name'} · <a href={`tel:${b.customer.phone}`}>{b.customer.phone}</a></div>
          <div><Link href={`/spaces/${b.spaceSlug}`} target="_blank">{b.spaceName}</Link> · owner {b.ownerName ?? '—'}</div>
          {b.cancelReason && <div className="faint">Cancelled{b.cancelledBy ? ` by ${b.cancelledBy}` : ''}: {b.cancelReason}</div>}
        </section>
        <section className="card stack">
          <h2 className="card-title">Payment</h2>
          <div>Amount: <strong>{rupees(b.amountPaise)}</strong></div>
          {b.payment ? (
            <>
              <div>Status: {b.payment.status}{b.payment.method ? ` · ${b.payment.method}` : ''}{b.paidAt ? ` · ${istDateTime(b.paidAt)}` : ''}</div>
              {b.payment.feePaise !== null && <div className="faint">Razorpay fee: {rupees(b.payment.feePaise)}</div>}
              <div className="faint" style={{ wordBreak: 'break-all' }}>Order {b.payment.orderId}{b.payment.paymentId ? ` · Payment ${b.payment.paymentId}` : ''}</div>
            </>
          ) : (
            <div className="faint">Not paid.</div>
          )}
          {b.refund && (
            <div className={`alert ${b.refund.status === 'failed' ? 'alert-bad' : 'alert-info'}`}>
              Refund {rupees(b.refund.amountPaise)} · {b.refund.status} · fee {rupees(b.refund.feePaise)} {FEE_TO[b.refund.feeChargedTo]}
            </div>
          )}
        </section>
      </div>

      {cancellable && (
        <form action={adminCancelBookingAction} className="card stack danger-card">
          <h2 className="card-title">Cancel this booking</h2>
          <input type="hidden" name="bookingId" value={b.id} />
          <div className="field">
            <label htmlFor="reason">Reason (the customer sees it)</label>
            <input id="reason" name="reason" required minLength={3} maxLength={200} placeholder="Space flooded; we are sorry for the trouble" />
          </div>
          {paid && (
            <div className="form-grid">
              <fieldset className="plain-fieldset stack-sm">
                <label>Razorpay fee ({rupees(fee)}) is paid by</label>
                <label className="check"><input type="radio" name="feeChargedTo" value="owner" defaultChecked /> The space (not the customer’s fault): full refund</label>
                <label className="check"><input type="radio" name="feeChargedTo" value="customer" /> The customer (their request): taken off the refund</label>
              </fieldset>
              <div className="field">
                <label htmlFor="refund">Refund amount in ₹ (empty = the full refund)</label>
                <input id="refund" name="refund" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" placeholder={`Up to ${(b.amountPaise / 100).toFixed(2)}`} />
              </div>
            </div>
          )}
          <div className="row">
            <button className="btn btn-danger" type="submit">{paid ? 'Cancel and refund' : 'Cancel booking'}</button>
            <span className="faint">The time is freed at once. Refunds are sent to Razorpay within 5 minutes. Recorded in the audit log.</span>
          </div>
        </form>
      )}
    </div>
  );
}
