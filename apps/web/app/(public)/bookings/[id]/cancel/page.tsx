import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { BookingView, CancelPreview } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import { cancelPaidBookingAction } from '@/lib/actions';
import { istDate, istTime, rupees } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata: Metadata = { title: 'Cancel booking', robots: { index: false } };

const RULES: Record<string, string> = {
  flexible: 'Flexible: full refund up to 24 hours before the start.',
  moderate: 'Moderate: full refund up to 48 hours before, 50% up to 24 hours before.',
  strict: 'Strict: full refund up to 7 days before the start.',
};

export default async function CancelBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}/cancel`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  let b: BookingView;
  let p: CancelPreview;
  try {
    [b, p] = await Promise.all([api<BookingView>(`/api/bookings/${id}`), api<CancelPreview>(`/api/bookings/${id}/cancel-preview`)]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="container section stack" style={{ maxWidth: 560 }}>
      <BackButton href={`/bookings/${id}`} label="Back to the booking" />
      <div className="page-head">
        <div>
          <h1 className="page-title">Cancel this booking?</h1>
          <p className="page-sub">{b.spaceName} · {istDate(b.startsAt)}, {istTime(b.startsAt)}–{istTime(b.endsAt)}</p>
        </div>
      </div>
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      {!p.canCancel ? (
        <div className="card stack">
          <p style={{ margin: 0 }}>{p.reason}</p>
          <p className="faint" style={{ margin: 0 }}>Need help? <Link href="/me/support">Chat with our team</Link>.</p>
        </div>
      ) : (
        <div className="card stack">
          <div className="refund-lines">
            <div><span>You paid</span><strong>{rupees(p.amountPaise)}</strong></div>
            <div><span>Refund under the rule ({p.refundPercent}%)</span><strong>{rupees(Math.floor((p.amountPaise * p.refundPercent) / 100))}</strong></div>
            {p.refundPercent > 0 && <div><span>Razorpay payment fee (not refundable)</span><strong>− {rupees(Math.min(p.feePaise, Math.floor((p.amountPaise * p.refundPercent) / 100)))}</strong></div>}
            <div className="refund-total"><span>You get back</span><strong>{rupees(p.refundPaise)}</strong></div>
            {p.depositRefundPaise > 0 && <div><span>Plus your security deposit back (minus its payment fee)</span><strong>{rupees(p.depositRefundPaise)}</strong></div>}
          </div>
          <p className="faint" style={{ margin: 0 }}>{b.status === 'awaiting_owner' ? 'The space has not confirmed yet, so the full amount is refundable (minus the payment fee).' : RULES[p.policy]}</p>
          {p.refundPaise === 0 && <div className="alert alert-warn">Under this space’s rule there is no refund any more. You can still cancel to free the time.</div>}
          <form action={cancelPaidBookingAction} className="row">
            <input type="hidden" name="bookingId" value={id} />
            <input type="hidden" name="expectedRefundPaise" value={p.refundPaise} />
            <button className="btn btn-danger" type="submit">Yes, cancel the booking</button>
            <Link href={`/bookings/${id}`} className="btn btn-ghost">Keep it</Link>
          </form>
          <p className="faint" style={{ margin: 0 }}>Refunds go back to your original payment method, usually within 5–7 working days.</p>
        </div>
      )}
    </div>
  );
}
