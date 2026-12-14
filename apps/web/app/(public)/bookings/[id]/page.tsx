import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { BookingDispute, BookingView, CustomerDamageClaim } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import { istDate, istTime, minutesLabel, rupees } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { CancelHoldButton, Countdown } from '@/components/HoldActions';
import { cancelRescheduleFormAction } from '@/lib/actions';
import { PayButton } from '@/components/PayButton';
import { Stars } from '@/components/Stars';
import { BackButton } from '@/components/BackButton';
import { DisputeDetails } from '@/components/DisputeDetails';
import { CustomerDamageClaimBox } from '@/components/CustomerDamageClaim';
import PhotoInput from '@/components/PhotoInput';

export const metadata: Metadata = { title: 'Booking' };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}`);
  let b: BookingView;
  try {
    b = await api<BookingView>(`/api/bookings/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const dispute = b.dispute ? await api<BookingDispute>(`/api/disputes/${b.dispute.id}`).catch(() => null) : null;
  const damage = b.damageClaimId ? await api<CustomerDamageClaim>(`/api/damage/${b.damageClaimId}`).catch(() => null) : null;
  const held = b.status === 'held' && b.holdExpiresAt;
  const canCancel = (b.status === 'confirmed' || b.status === 'awaiting_owner') && new Date(b.startsAt).getTime() > Date.now();
  const refundText = b.refund
    ? b.refund.status === 'processed'
      ? `${rupees(b.refund.amountPaise)} has been refunded to your original payment method.`
      : b.refund.status === 'failed'
        ? `Your refund of ${rupees(b.refund.amountPaise)} needs our attention. Our team has been told and will contact you.`
        : `A refund of ${rupees(b.refund.amountPaise)} is on its way. Banks usually take 5–7 working days.`
    : null;

  return (
    <div className="container section stack" style={{ maxWidth: 640 }}>
      {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      <div className="card stack" style={{ gap: 16 }}>
        <div className="row">
          <h1 style={{ fontSize: '1.5rem', margin: 0 }}>{b.spaceName}</h1>
          <span className="spacer" />
          <StatusBadge status={b.status} />
        </div>
        <div className="row booking-when-row">
          <span className="muted">
            {istDate(b.startsAt)} · {istTime(b.startsAt)} to {istTime(b.endsAt)} ({minutesLabel(b.durationMinutes)})
          </span>
          {b.reschedule.canReschedule && (
            <Link href={`/bookings/${b.id}/reschedule`} className="btn btn-ghost btn-small">Reschedule ({b.reschedule.remaining} left)</Link>
          )}
        </div>
        {b.status === 'confirmed' && !b.reschedule.canReschedule && !b.reschedule.pending && new Date(b.startsAt).getTime() > Date.now() && (
          <p className="faint" style={{ margin: 0 }}>
            {b.reschedule.remaining === 0 ? 'This booking has been rescheduled the maximum number of times.' : 'Rescheduling closes 24 hours before the start.'}
          </p>
        )}
        <div className="row">
          <span>Booking code</span>
          <span className="spacer" />
          <span className="booking-code">{b.code}</span>
        </div>
        <p className="faint" style={{ margin: 0 }}>Show this code at the space. The space only gets your first name and this code.</p>
        {b.accessNote && (
          <div className="fix-box" style={{ margin: 0 }}>
            <strong>Key and entry</strong>
            <p style={{ margin: '4px 0 0', whiteSpace: 'pre-line', fontStyle: 'normal' }}>{b.accessNote}</p>
            <p className="faint" style={{ margin: '4px 0 0', fontStyle: 'normal' }}>Trouble getting in? Use Help &amp; support and our team will sort it out.</p>
          </div>
        )}
        <div className="row">
          <span>Total</span>
          <span className="spacer" />
          <span className="price" style={{ fontSize: '1.3rem' }}>
            {rupees(b.amountPaise)}
          </span>
        </div>

        {held ? (
          <div className="stack hold-box" style={{ alignItems: 'center', textAlign: 'center' }}>
            <span className="muted">Your slot is held for</span>
            <Countdown until={b.holdExpiresAt!} />
            <PayButton bookingId={b.id} amountPaise={b.amountPaise} />
            <CancelHoldButton bookingId={b.id} small />
          </div>
        ) : b.status === 'awaiting_owner' ? (
          <p className="alert alert-info" style={{ margin: 0 }}>
            Paid. The space confirms requests within 24 hours. If it cannot take your booking, you get a full refund.
          </p>
        ) : b.status === 'confirmed' ? (
          <p className="alert alert-ok" style={{ margin: 0 }}>Paid and confirmed. See you at the space!</p>
        ) : b.status === 'cancelled' || b.status === 'refunded' ? (
          <p className="alert alert-bad" style={{ margin: 0 }}>
            This booking is cancelled and the time has been released.{refundText ? '' : b.paidAt ? ' No refund applies under the cancellation rule.' : ''}
          </p>
        ) : null}
        {refundText && <p className={`alert ${b.refund?.status === 'processed' ? 'alert-ok' : 'alert-info'}`} style={{ margin: 0 }}>{refundText}{b.refund && b.refund.feeChargedTo === 'customer' && b.refund.feePaise > 0 ? ` (Razorpay's payment fee of ${rupees(b.refund.feePaise)} is not refundable.)` : ''}</p>}
        {b.canReview && (
          <div className="alert alert-info row" style={{ margin: 0 }}>
            <span>How was your session? Your review helps other creators.</span>
            <span className="spacer" />
            <Link href={`/bookings/${b.id}/review`} className="btn btn-small">Rate your session</Link>
          </div>
        )}
        {b.reviewRating !== null && <p className="faint" style={{ margin: 0 }}>Your review: <Stars rating={b.reviewRating} /> Thank you!</p>}
        {b.reschedule.pending && (
          <div className="fix-box fix-box-info">
            <strong>Reschedule requested</strong>
            <span style={{ fontStyle: 'normal' }}>
              New time asked: {istDate(b.reschedule.pending.newStartsAt)}, {istTime(b.reschedule.pending.newStartsAt)} – {istTime(b.reschedule.pending.newEndsAt)}.
              The space answers by {istDate(b.reschedule.pending.respondBy)}, {istTime(b.reschedule.pending.respondBy)}; until then your booking keeps its time.
            </span>
            <form action={cancelRescheduleFormAction}>
              <input type="hidden" name="bookingId" value={b.id} />
              <button className="btn btn-ghost btn-small" type="submit">Withdraw request</button>
            </form>
          </div>
        )}
        {canCancel && (
          <div className="row">
            <span className="spacer" />
            <Link href={`/bookings/${b.id}/cancel`} className="btn btn-danger btn-small">Cancel booking…</Link>
          </div>
        )}

        {b.canReportIssue && (
          <div className="fix-box fix-box-info">
            <strong>Space not clean or not ready?</strong>
            <span>Tell us within 30 minutes of the start, with a photo, and we will make it right.</span>
            <div><Link href={`/bookings/${b.id}/report`} className="btn btn-small">Report a problem with the space</Link></div>
          </div>
        )}
        {damage && <CustomerDamageClaimBox c={damage} />}
        {b.deposit && (
          <div className="dispute-part">
            <strong>Security deposit: {rupees(b.depositPaise)}</strong>
            <span className="faint">
              {b.deposit.status === 'held'
                ? 'Held until 48 hours after your booking (or a damage decision), then refunded minus Razorpay’s small fee on it.'
                : b.deposit.status === 'refund_pending'
                  ? `Refund of ${rupees(b.deposit.refundPaise ?? 0)} on its way.`
                  : `Refunded ${rupees(b.deposit.refundPaise ?? 0)}.`}
              {b.deposit.keptPaise > 0 ? ` ${rupees(b.deposit.keptPaise)} was kept for damage.` : ''}
            </span>
          </div>
        )}
        {b.canAddCheckinPhotos && (
          <form id="checkin" action={`/bookings/${b.id}/checkin`} method="post" encType="multipart/form-data" className="fix-box fix-box-info">
            <strong>Check-in photos (optional)</strong>
            <span>Take a few photos of the space and equipment as you find them. Only our team sees them; they protect you if anything is reported later.</span>
            <PhotoInput name="photos" accept="image/jpeg,image/png,image/webp" capture="environment" multiple required />
            <div><button className="btn btn-ghost btn-small" type="submit">Save check-in photos</button></div>
          </form>
        )}
        {dispute && (
          <section className="card stack">
            <h2 className="card-title">Your report</h2>
            <DisputeDetails d={dispute} viewer="customer" />
          </section>
        )}
        {b.status === 'confirmed' && !b.canReportIssue && !dispute && new Date(b.startsAt).getTime() > Date.now() && (
          <p className="faint" style={{ margin: 0 }}>If the space is not clean or ready when you arrive, you can report it here within 30 minutes of the start.</p>
        )}

        <div className="row">
          <BackButton href="/bookings" label="Back to my bookings" />
          <span className="spacer" />
          <Link href={`/spaces/${b.spaceId}`} className="btn btn-ghost btn-small">View space</Link>
        </div>
      </div>
    </div>
  );
}
