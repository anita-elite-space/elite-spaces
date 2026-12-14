import type { Metadata } from 'next';
import Link from 'next/link';
import { DEPOSIT_RELEASE_HOURS, MAX_RESCHEDULES, RESCHEDULE_MIN_HOURS, RESCHEDULE_WINDOW_DAYS } from '@elite/shared';
import { LEGAL, LEGAL_IS_DRAFT } from '@/lib/legal';

export const metadata: Metadata = { title: 'Terms of use' };

// Written to match how the app works today (bookings, cancellations, deposits, owners' rules).
// Have a lawyer review it before launch, and update it when the rules in the app change.
export default function TermsPage() {
  return (
    <div className="container section legal" style={{ maxWidth: 760 }}>
      <h1>Terms of use</h1>
      <p className="muted">Last updated: {LEGAL.lastUpdated}</p>
      {LEGAL_IS_DRAFT && <p className="alert alert-warn">Draft: business details are still being completed.</p>}

      <p>
        These terms are an agreement between you and {LEGAL.businessName} (&ldquo;Elite Spaces&rdquo;, &ldquo;we&rdquo;), {LEGAL.address}. By creating
        an account or using Elite Spaces you accept them, together with our <Link href="/privacy">Privacy policy</Link> and{' '}
        <Link href="/code-of-conduct">Code of conduct</Link>.
      </p>

      <h2>1. What Elite Spaces is</h2>
      <p>
        Elite Spaces is an online marketplace where people book creative spaces (dance, music, podcast, photo, fitness, workshop and event
        spaces) by the hour, and space owners list them. Owners provide the spaces; Elite Spaces runs the platform, takes payments, verifies
        owners and properties, and helps when something goes wrong.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>You must be 18 or older and give true information.</li>
        <li>You sign in with a one-time code sent to your mobile number. Never share it; our team will never ask for it.</li>
        <li>You are responsible for what happens on your account. Tell us at once if you think someone else used it.</li>
        <li>You can delete your account at any time in <Link href="/account">Profile and settings</Link>.</li>
      </ul>

      <h2>3. Booking a space</h2>
      <ul>
        <li>When you choose a time, we hold it for 10 minutes while you pay. A booking is confirmed only when our payment partner (Razorpay) confirms the payment.</li>
        <li>Some spaces confirm at once; others send your paid request to the owner, who answers within 24 hours. If the owner declines or does not answer, you get a full refund.</li>
        <li>Prices are set by Elite Spaces and shown before you pay. They can differ by time of day and day of the week.</li>
        <li>A refundable security deposit may be added. It is returned {DEPOSIT_RELEASE_HOURS} hours after your booking if there is no damage, or at once if you cancel. The payment fee on it is not refunded.</li>
        <li>Show your booking code at the space. Use the space only for the booked time and purpose, follow its house rules and leave it as you found it.</li>
      </ul>

      <h2>4. Cancelling and changing a booking</h2>
      <ul>
        <li>
          Each space has a cancellation rule shown before you book. <strong>Flexible:</strong> full refund up to 24 hours before.{' '}
          <strong>Moderate:</strong> full refund up to 48 hours before, half up to 24 hours. <strong>Strict:</strong> full refund up to 7 days before.
        </li>
        <li>When you cancel yourself, the payment partner&rsquo;s fee is not refunded. If the space or Elite Spaces cancels, you get a full refund.</li>
        <li>
          You can reschedule a confirmed booking up to {RESCHEDULE_MIN_HOURS} hours before it starts, to a free time with the same length and price within{' '}
          {RESCHEDULE_WINDOW_DAYS} days of the original date, at most {MAX_RESCHEDULES} times. Some spaces need the owner to approve the new time.
        </li>
        <li>Refunds are sent to the original payment method; banks usually show them within 5 to 7 working days.</li>
      </ul>

      <h2>5. Problems at the space and damage</h2>
      <ul>
        <li>If a space is not clean or not ready, report it with photos from 15 minutes before to 30 minutes after the start. Our team decides and may refund you fully or partly.</li>
        <li>You are responsible for damage you or your guests cause during your booking. Owners report damage to our team within 24 hours after the booking; you can accept or dispute it within 48 hours; our team decides. Amounts you are found liable for are taken from the deposit first, and any rest is paid by a payment link. You cannot make new bookings until it is paid.</li>
      </ul>

      <h2>6. Space owners</h2>
      <ul>
        <li>You must own the space or have the right to rent it out, and your listing (details, photos, address, hours, equipment) must be true and kept up to date.</li>
        <li>Every space is checked by our verification team (your ID, property documents and a site visit) before it goes live. You confirm the documents you provide are genuine.</li>
        <li>Elite Spaces sets the prices customers pay and may run offers within the rates and discounts you agree to. Customers pay Elite Spaces; you must never take payment from a customer directly.</li>
        <li>We pay you weekly by bank transfer for completed bookings, after our commission and any payment fees charged to the space, as shown in your dashboard.</li>
        <li>You must keep the space clean and ready at the start of every booking (see the Cleaning &amp; readiness terms you accept when sending a space for review). If a customer&rsquo;s &ldquo;not ready&rdquo; report is upheld, you are not paid for that booking.</li>
        <li>You do not receive customers&rsquo; contact details. All contact goes through our team.</li>
        <li>You let Elite Spaces show your photos and listing details on our website, app and marketing while the space is listed.</li>
        <li>You can close a space at any time; bookings already made still go ahead.</li>
      </ul>

      <h2>7. What you must not do</h2>
      <ul>
        <li>Contact other users to arrange bookings or payments outside Elite Spaces.</li>
        <li>Post false, unlawful, offensive or misleading content, or someone else&rsquo;s photos without permission.</li>
        <li>Harass anyone, or use a space for anything illegal or unsafe.</li>
        <li>Try to break, overload or get around the security of the service, or use someone else&rsquo;s account.</li>
      </ul>
      <p>We may hide content, pause or close accounts and spaces that break these terms or put people at risk.</p>

      <h2>8. Liability</h2>
      <p>
        Owners are responsible for their spaces and customers for how they use them. Elite Spaces works hard to verify listings and keep the
        service running, but we do not guarantee it will always be available or error-free. As far as the law allows, our total liability
        for any booking is limited to the amount paid for that booking. Nothing in these terms limits rights you have by law.
      </p>

      <h2>9. Changes and law</h2>
      <ul>
        <li>We may update these terms; important changes will be shown in the app before they apply.</li>
        <li>These terms are governed by the laws of India. Courts in Pune, Maharashtra have jurisdiction.</li>
      </ul>

      <h2>10. Contact</h2>
      <p>
        {LEGAL.businessName}, {LEGAL.address}. Questions or complaints: <Link href="/help">Help &amp; support</Link>, or our Grievance Officer{' '}
        {LEGAL.grievanceOfficer} ({LEGAL.grievanceEmail}).
      </p>
    </div>
  );
}
