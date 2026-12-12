// A report as shown to the customer, the owner and admins: issue, notes, photos, reply and outcome.
import { DISPUTE_ISSUE_LABELS, type BookingDispute } from '@elite/shared';
import { istDateTime, rupees } from '@/lib/format';

export const DISPUTE_STATUS_LABELS: Record<BookingDispute['status'], { text: string; tone: string }> = {
  open: { text: 'Being checked', tone: 'badge-warn' },
  upheld: { text: 'Upheld: full refund', tone: 'badge-ok' },
  partial: { text: 'Partly upheld', tone: 'badge-ok' },
  rejected: { text: 'Not upheld', tone: 'badge-muted' },
};

export function DisputeDetails({ d, viewer }: { d: BookingDispute; viewer: 'customer' | 'owner' | 'admin' }) {
  const photos = (by: 'customer' | 'owner') => d.files.filter((f) => f.by === by);
  const gallery = (by: 'customer' | 'owner') =>
    photos(by).length > 0 && (
      <div className="dispute-photos">
        {photos(by).map((f) => (
          <a key={f.id} href={`/disputes/files/${d.id}/${f.id}`} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- private photo streamed by our own site */}
            <img src={`/disputes/files/${d.id}/${f.id}`} alt={`Photo from the ${by}`} loading="lazy" />
          </a>
        ))}
      </div>
    );
  const customer = viewer === 'customer' ? 'You' : d.customerFirstName ?? 'The customer';
  const owner = viewer === 'owner' ? 'You' : 'The space';
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row">
        <span className={`badge ${DISPUTE_STATUS_LABELS[d.status].tone}`}>{DISPUTE_STATUS_LABELS[d.status].text}</span>
        <span className="faint">Booking <span className="booking-code">{d.bookingCode}</span> · {d.spaceName} · {istDateTime(d.startsAt)}</span>
      </div>
      <div className="dispute-part">
        <strong>{customer} reported: {DISPUTE_ISSUE_LABELS[d.issue]}</strong>
        <span className="faint">{istDateTime(d.createdAt)}</span>
        {d.note && <p className="tl-text">“{d.note}”</p>}
        {gallery('customer')}
      </div>
      <div className="dispute-part">
        <strong>{owner} replied</strong>
        {d.ownerReply ? (
          <>
            <span className="faint">{d.ownerRepliedAt ? istDateTime(d.ownerRepliedAt) : ''}</span>
            <p className="tl-text">“{d.ownerReply}”</p>
            {gallery('owner')}
          </>
        ) : <span className="faint">No reply yet.</span>}
      </div>
      {d.status !== 'open' && (
        <div className="dispute-part">
          <strong>Elite Spaces decided: {DISPUTE_STATUS_LABELS[d.status].text}</strong>
          {d.decidedAt && <span className="faint">{istDateTime(d.decidedAt)}</span>}
          {viewer !== 'owner' && d.refundPaise ? <span>Refund: <strong>{rupees(d.refundPaise)}</strong></span> : null}
          {d.decisionNote && <p className="tl-text">“{d.decisionNote}”</p>}
        </div>
      )}
    </div>
  );
}
