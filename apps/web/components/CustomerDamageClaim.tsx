// The customer's view of a damage claim: only our team's message, the photos we shared, their reply and the outcome.
import { MAX_DAMAGE_PHOTOS, type CustomerDamageClaim } from '@elite/shared';
import { simulateDamagePayAction } from '@/lib/actions';
import { istDateTime, rupees } from '@/lib/format';
import PhotoInput from '@/components/PhotoInput';

const STATUS: Record<CustomerDamageClaim['status'], string> = {
  with_team: '', rejected: '',
  with_customer: 'Waiting for your reply',
  accepted: 'You accepted: our team is deciding',
  disputed: 'You disputed: our team is deciding',
  not_liable: 'Closed: nothing to pay',
  liable: 'Payment needed',
  paid: 'Settled',
};

export function CustomerDamageClaimBox({ c }: { c: CustomerDamageClaim }) {
  // Development without Razorpay keys gives fake links; those are paid with the simulate button.
  const isFake = Boolean(c.paymentLinkUrl?.startsWith('fake-razorpay://'));
  const shared = c.files.filter((f) => f.by === 'owner');
  return (
    <section id="damage" className="card stack">
      <div className="row">
        <h2 className="card-title" style={{ margin: 0 }}>Damage reported after your booking</h2>
        <span className={`badge ${c.status === 'liable' ? 'badge-bad' : c.status === 'with_customer' ? 'badge-warn' : 'badge-muted'}`}>{STATUS[c.status]}</span>
      </div>
      {c.teamMessage && <div className="dispute-part"><strong>Message from Elite Spaces</strong><p className="tl-text">{c.teamMessage}</p></div>}
      {shared.length > 0 && (
        <div className="dispute-photos">
          {shared.map((f) => (
            <a key={f.id} href={`/damage/files/${c.id}/${f.id}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- private photo streamed by our own site */}
              <img src={`/damage/files/${c.id}/${f.id}`} alt="Photo shared by our team" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>Amount claimed: <strong>{rupees(c.amountClaimedPaise)}</strong>. You talk only to our team; the space never gets your details.</p>

      {c.status === 'with_customer' && (
        <form action={`/bookings/${c.bookingId}/damage/${c.id}/respond`} method="post" encType="multipart/form-data" className="stack" style={{ gap: 10 }}>
          <span className="faint">Please reply by <strong>{c.responseDueAt ? istDateTime(c.responseDueAt) : ''}</strong>. If you do not, our team decides on what it has.</span>
          <label className="check"><input type="radio" name="response" value="accept" required /> I accept it</label>
          <label className="check"><input type="radio" name="response" value="dispute" /> I dispute it</label>
          <div className="field">
            <label htmlFor="damage-note">Your side <span className="faint">(optional)</span></label>
            <textarea id="damage-note" name="note" rows={3} maxLength={1000} placeholder="e.g. It was already broken when we arrived; see my check-in photos." />
          </div>
          <div className="field">
            <label htmlFor="damage-photos">Photos <span className="faint">(optional, up to {MAX_DAMAGE_PHOTOS})</span></label>
            <PhotoInput id="damage-photos" name="photos" accept="image/jpeg,image/png,image/webp" multiple />
          </div>
          <div><button className="btn" type="submit">Send to Elite Spaces</button></div>
        </form>
      )}
      {c.note && <div className="dispute-part"><strong>Your reply: {c.response === 'accept' ? 'accepted' : 'disputed'}</strong><p className="tl-text">“{c.note}”</p></div>}
      {(c.status === 'liable' || c.status === 'paid' || c.status === 'not_liable') && (
        <div className="dispute-part">
          <strong>{c.status === 'not_liable' ? 'Our team decided: nothing to pay' : `Our team decided: ${rupees(c.decidedAmountPaise ?? 0)}`}</strong>
          {c.decisionNote && <p className="tl-text">“{c.decisionNote}”</p>}
          {c.status === 'paid' && <span className="faint">Settled{c.paidAt ? ` ${istDateTime(c.paidAt)}` : ''}. Any part of your deposit not needed is refunded.</span>}
        </div>
      )}
      {c.status === 'liable' && c.paymentLinkUrl && (
        <div className="row">
          {isFake ? (
            <form action={simulateDamagePayAction}>
              <input type="hidden" name="claimId" value={c.id} />
              <input type="hidden" name="bookingId" value={c.bookingId} />
              <button className="btn" type="submit">Pay now (development: simulate)</button>
            </form>
          ) : (
            <a href={c.paymentLinkUrl} className="btn" target="_blank" rel="noreferrer">Pay now on Razorpay</a>
          )}
          <span className="faint">You can make new bookings again once it is paid.</span>
        </div>
      )}
    </section>
  );
}
