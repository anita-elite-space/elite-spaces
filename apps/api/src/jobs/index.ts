import cron from 'node-cron';
import { expireHolds } from './expireHolds';
import { sendReminders } from './sendReminders';
import { buildPayoutReport } from './payoutReport';
import { purgeDueAccounts } from '../modules/users/service';

export function startJobs() {
  cron.schedule('* * * * *', () => void expireHolds());          // every minute
  cron.schedule('*/15 * * * *', () => void sendReminders());     // every 15 minutes
  cron.schedule('30 2 * * 1', () => void buildPayoutReport());   // Monday 02:30 UTC
  // Accounts whose 14-day deletion grace period has ended: remove personal data and files.
  cron.schedule('17 * * * *', () => void purgeDueAccounts().catch((err) => console.error('[purge] failed', err)));
}
