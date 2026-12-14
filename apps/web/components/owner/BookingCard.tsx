import type { OwnerBooking } from '@elite/shared';
import { approveBookingAction, approveRescheduleAction, declineBookingAction, declineRescheduleAction } from '@/lib/owner-actions';
import { istDate, istTime, minutesLabel, STATUS_LABELS } from '@/lib/format';

const TONE: Record<string, string> = {
  awaiting_owner: 'badge-warn', confirmed: 'badge-ok', completed: 'badge-info', cancelled: 'badge-muted', refunded: 'badge-muted', no_show: 'badge-bad', held: 'badge-muted',
};

/** "in 5 h 20 min" until the answer deadline. */
function timeLeft(iso: string): string {
  const min = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/** One booking in the owner dashboard. Requests get Approve / Decline. */
export function BookingCard({ b, back }: { b: OwnerBooking; back: string }) {
  const request = b.status === 'awaiting_owner';
  const move = b.status === 'confirmed' ? b.reschedule.pending : null;
  return (
    <article className={`booking-card ${request || move ? 'is-request' : ''}`}>
      <div className="booking-when">
        <strong>{istDate(b.startsAt)}</strong>
        <span>{istTime(b.startsAt)}–{istTime(b.endsAt)}</span>
        <span className="faint">{minutesLabel(b.durationMinutes)}</span>
      </div>
      <div className="booking-info">
        <div className="row" style={{ gap: 8 }}>
          <strong>{b.spaceName}</strong>
          <span className={`badge ${TONE[b.status] ?? ''}`}>{request ? 'Request' : STATUS_LABELS[b.status] ?? b.status}</span>
          {b.refundDue && <span className="badge badge-info">Refund due</span>}
          {b.dispute && <a href={`/owner/disputes/${b.dispute.id}`} className={`badge ${b.dispute.status === 'open' ? 'badge-bad' : 'badge-muted'}`}>{b.dispute.status === 'open' ? 'Customer report: reply' : 'Customer report'}</a>}
        </div>
        <div className="booking-customer">
          {b.renter.firstName ?? 'Customer'} · <span className="booking-code">{b.code}</span>
          <span className="faint"> · the customer shows this code at the space</span>
        </div>
        {b.cancelReason && b.status !== 'confirmed' && <div className="faint">{b.cancelReason}</div>}
        {request && b.respondBy && <div className="booking-deadline">Answer within {timeLeft(b.respondBy)}, or it is declined automatically.</div>}
        {move && (
          <div className="booking-move">
            <strong>Customer asks to move it to {istDate(move.newStartsAt)}, {istTime(move.newStartsAt)}–{istTime(move.newEndsAt)}</strong>
            <div className="booking-deadline">Answer within {timeLeft(move.respondBy)}, or the booking keeps its time.</div>
          </div>
        )}
      </div>
      <div className="booking-side">
        <a href="/me/support" className="faint">Need to reach the customer? Ask our team</a>
        {b.canReportDamage && <a href={`/owner/damage/new?booking=${b.id}`} className="btn btn-ghost btn-small">Report damage</a>}
        {b.ownerDamageClaimId && <a href={`/owner/damage/${b.ownerDamageClaimId}`} className="badge badge-warn">Damage claim</a>}
        {move && (
          <div className="booking-actions">
            <form action={approveRescheduleAction}>
              <input type="hidden" name="requestId" value={move.id} />
              <input type="hidden" name="back" value={back} />
              <button className="btn btn-small" type="submit">✓ Approve new time</button>
            </form>
            <details className="decline-box">
              <summary>Decline</summary>
              <form action={declineRescheduleAction} className="stack-sm decline-form">
                <input type="hidden" name="requestId" value={move.id} />
                <input type="hidden" name="back" value={back} />
                <label htmlFor={`rs-reason-${b.id}`}>Reason (optional, the customer sees it)</label>
                <input id={`rs-reason-${b.id}`} name="reason" maxLength={200} placeholder="Space not available at that time" />
                <button className="btn btn-danger btn-small" type="submit">Decline new time</button>
              </form>
            </details>
          </div>
        )}
        {request && (
          <div className="booking-actions">
            <form action={approveBookingAction}>
              <input type="hidden" name="bookingId" value={b.id} />
              <input type="hidden" name="back" value={back} />
              <button className="btn btn-small" type="submit">✓ Approve</button>
            </form>
            <details className="decline-box">
              <summary>Decline</summary>
              <form action={declineBookingAction} className="stack-sm decline-form">
                <input type="hidden" name="bookingId" value={b.id} />
                <input type="hidden" name="back" value={back} />
                <label htmlFor={`reason-${b.id}`}>Reason (the customer sees it)</label>
                <input id={`reason-${b.id}`} name="reason" required minLength={3} maxLength={200} placeholder="Space not available at that time" />
                <button className="btn btn-danger btn-small" type="submit">Decline (customer is refunded)</button>
              </form>
            </details>
          </div>
        )}
      </div>
    </article>
  );
}
