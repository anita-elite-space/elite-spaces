import cron from 'node-cron';
import { expireHolds } from './expireHolds';
import { completeBookings } from './completeBookings';
import { sendReminders } from './sendReminders';
import { buildPayoutReport } from './payoutReport';
import { purgeDueAccounts } from '../modules/users/service';
import { autoDeclineOverdue } from '../modules/owner/service';
import { expireRescheduleRequests } from '../modules/bookings/reschedule';
import { processRefunds } from '../modules/payments/service';
import { finalizeClosures } from '../modules/owner/closing';
import { deleteExpiredFiles, suspendOverdue } from '../modules/propertyVerification/service';

export function startJobs() {
  cron.schedule('* * * * *', () => void expireHolds());          // every minute
  cron.schedule('*/15 * * * *', () => void sendReminders());     // every 15 minutes
  // Daily 03:10 UTC: pause live spaces that missed the 14-day verification deadline; delete old verification files.
  cron.schedule('10 3 * * *', () => void suspendOverdue().then(() => deleteExpiredFiles()).catch((err) => console.error('[jobs] property verification', err)));
  cron.schedule('*/15 * * * *', () => void finalizeClosures().catch((err) => console.error('[jobs] finalizeClosures', err))); // closed after the last booking
  // Paid bookings whose end time has passed become 'completed' (reviews and payouts use them).
  cron.schedule('*/15 * * * *', () => void completeBookings().catch((err) => console.error('[complete] failed', err)));
  cron.schedule('30 2 * * 1', () => void buildPayoutReport().catch((err) => console.error('[payouts] failed', err))); // Monday 8 am IST
  // Booking requests the studio did not answer in time are declined (and marked for refund).
  cron.schedule('*/5 * * * *', () => void autoDeclineOverdue().catch((err) => console.error('[auto-decline] failed', err)));
  cron.schedule('*/5 * * * *', () => void expireRescheduleRequests().catch((err) => console.error('[reschedule-expiry] failed', err)));
  // Refunds: create them for declined requests, send pending ones to Razorpay (safe to retry).
  cron.schedule('*/5 * * * *', () => void processRefunds().catch((err) => console.error('[refunds] failed', err)));
  // Accounts whose 14-day deletion grace period has ended: remove personal data and files.
  cron.schedule('17 * * * *', () => void purgeDueAccounts().catch((err) => console.error('[purge] failed', err)));
}
