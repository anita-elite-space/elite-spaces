// Cancellation rules for studio bookings (shown to owners when they choose a rule, and to customers before
// they cancel). Money is integer paise. Razorpay's fee is taken off a customer's own cancellation refund.
import type { CancellationPolicy } from '@elite/shared';

const HOUR = 3_600_000;

/** Percent of the booking amount refunded when the customer cancels at `now`. */
export function refundPercent(policy: CancellationPolicy, startsAt: Date, now = new Date()): number {
  const hoursBefore = (startsAt.getTime() - now.getTime()) / HOUR;
  if (hoursBefore <= 0) return 0;
  switch (policy) {
    case 'flexible':
      return hoursBefore >= 24 ? 100 : 0;
    case 'moderate':
      return hoursBefore >= 48 ? 100 : hoursBefore >= 24 ? 50 : 0;
    case 'strict':
      return hoursBefore >= 7 * 24 ? 100 : 0;
  }
}

/** What the customer gets back: the policy share, minus Razorpay's fee (never below 0). */
export function customerRefund(amountPaise: number, percent: number, feePaise: number): number {
  if (percent <= 0) return 0;
  const share = Math.floor((amountPaise * percent) / 100);
  return Math.max(0, share - feePaise);
}
