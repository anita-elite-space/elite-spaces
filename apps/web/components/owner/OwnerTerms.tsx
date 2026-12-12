// Space owner terms that owners accept in Details (OWNER_TERMS_VERSION). Bump the version when the text changes.
import { DISPUTE_STRIKE_DAYS, DISPUTE_STRIKE_LIMIT, DISPUTE_WINDOW_AFTER_MINUTES } from '@elite/shared';

export function OwnerTerms() {
  return (
    <div className="owner-terms">
      <strong>Cleaning &amp; readiness</strong>
      <ul>
        <li>Your space must be clean and ready, with the listed equipment working, at the start of every booking. Use the cleaning time between bookings for this.</li>
        <li>If it is not, the customer can report it within {DISPUTE_WINDOW_AFTER_MINUTES} minutes of the start, with photos. You can reply with your side.</li>
        <li>If our team upholds the report, the booking is cancelled with a full refund to the customer, <strong>you get no payment for that booking</strong>, and Razorpay&apos;s fee is charged to you. If only part of the time was affected, a partial refund comes off your payment.</li>
        <li>A booking with an open report is held out of your weekly payout until our team decides.</li>
        <li>{DISPUTE_STRIKE_LIMIT} upheld reports in {DISPUTE_STRIKE_DAYS} days pause the space for review.</li>
      </ul>
    </div>
  );
}
