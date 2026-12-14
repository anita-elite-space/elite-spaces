import type { Metadata } from 'next';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { requireTalentOpen } from '@/lib/launch';

export const metadata: Metadata = { title: 'Talent Agreement' };

// DRAFT based on docs/product/elite-talent-business-rules.md. Must be reviewed by a lawyer before launch.
// When this text changes, change TALENT_AGREEMENT_VERSION in @elite/shared so talent accept the new version.
export default async function TalentAgreementPage() {
  await requireTalentOpen();
  return (
    <div className="container section legal" style={{ maxWidth: 820 }}>
      <div className="alert alert-warn" style={{ marginBottom: 20 }}>
        <strong>Draft – needs review by a lawyer before launch.</strong> Version {TALENT_AGREEMENT_VERSION}.
      </div>
      <h1>Elite Talent – Talent Agreement</h1>
      <p className="muted">
        This agreement is between you (the “Talent”, an individual performer or a group) and Elite Spaces (“we”, “us”), which runs
        the Elite Talent marketplace. By submitting your profile you accept it.
      </p>

      <h2>1. What we do</h2>
      <p>
        Elite Talent is a managed marketplace. We introduce you to customers who want to book talent for events, agree the fee with
        you, collect payment from the customer, coordinate the event and pay you. We are the only point of contact between you and the
        customer.
      </p>

      <h2>2. Your profile and verification</h2>
      <ul>
        <li>The information you give us must be true, and all photos, videos and other content must be your own work.</li>
        <li>You agree to identity verification (a government ID and a live selfie) and may be asked for an audition video and proof that you own your social media accounts.</li>
        <li>Your profile is shown to customers only after we approve it. Customers see only your stage name and first name.</li>
        <li>We may change your badge, ask for changes, reject, suspend or block your profile, with a reason, as set out in our rules.</li>
      </ul>

      <h2>3. No direct contact</h2>
      <ul>
        <li>You must not share your phone number, email, address, social media handles or any other way to contact you with customers, or ask for theirs.</li>
        <li>All communication with customers happens on the Elite Spaces platform. Messages that contain contact details are hidden and reviewed by our team.</li>
      </ul>

      <h2>4. Non-circumvention</h2>
      <ul>
        <li>For 12 months after a customer is introduced to you through Elite Spaces, you must not accept work from that customer, or anyone acting for them, outside the platform.</li>
        <li>If you do, you agree to pay a penalty equal to our commission on that booking (or a fixed amount we set), and your profile may be suspended or blocked.</li>
      </ul>

      <h2>5. Fees and payment</h2>
      <ul>
        <li>All payments go through Elite Spaces. You must never take money directly from a customer.</li>
        <li>Our commission is 20% of the talent fee (15% on repeat bookings from the same customer). Talent who join in our first 3 months pay no commission during the launch offer.</li>
        <li>We pay you within 2 working days after the event is completed, minus commission, only to a bank account in your own name. Payouts are held while a dispute is open.</li>
        <li>You are responsible for your own taxes. We deduct TDS where the law requires it.</li>
      </ul>

      <h2>6. At the event</h2>
      <ul>
        <li>Arrive at least 30 minutes before the performance time, and follow the agreed dress code, song list and duration.</li>
        <li>No drinking or inappropriate behaviour at events.</li>
        <li>Keep your availability up to date and reply to enquiries within 24 hours.</li>
      </ul>

      <h2>7. Cancellations and no-shows</h2>
      <ul>
        <li>If you cancel, the customer gets a full refund or a replacement talent.</li>
        <li>A cancellation less than 7 days before the event is a warning; two late cancellations lead to suspension.</li>
        <li>A no-show leads to immediate suspension and a penalty.</li>
      </ul>

      <h2>8. Reviews and disputes</h2>
      <p>
        Customers with a completed booking can review you. Either side can raise a dispute within 48 hours after the event. We review
        the evidence and both sides’ statements; our decision is final and is recorded.
      </p>

      <h2>9. Privacy</h2>
      <p>
        We collect only what we need, keep your ID and bank details visible only to authorised staff, show only masked ID data, and
        follow India’s Digital Personal Data Protection Act. You can ask us to delete your data, except records we must keep by law.
        See our <a href="/privacy">privacy policy</a>.
      </p>

      <h2>10. Ending this agreement</h2>
      <p>
        You can close your profile at any time. The non-circumvention clause continues for 12 months after your last introduction
        through us. A blocked talent cannot reapply; a rejected talent may reapply after 30 days.
      </p>
    </div>
  );
}
