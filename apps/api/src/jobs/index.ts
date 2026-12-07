import cron from 'node-cron';
import { expireHolds } from './expireHolds';
import { sendReminders } from './sendReminders';
import { buildPayoutReport } from './payoutReport';

export function startJobs() {
  cron.schedule('* * * * *', () => void expireHolds());          // every minute
  cron.schedule('*/15 * * * *', () => void sendReminders());     // every 15 minutes
  cron.schedule('30 2 * * 1', () => void buildPayoutReport());   // Monday 02:30 UTC
}
