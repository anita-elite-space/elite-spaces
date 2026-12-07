// Cancel bookings in status 'held' past hold_expires_at and delete their booking_slots rows.
import { withTransaction } from '../config/db';
import { releaseExpiredHolds } from '../modules/bookings/service';

export async function expireHolds(): Promise<number> {
  try {
    const count = await withTransaction((conn) => releaseExpiredHolds(conn));
    if (count > 0) console.log(`[jobs] expired ${count} hold(s)`);
    return count;
  } catch (err) {
    // A failed run must not crash the server; the next run (1 minute later) retries.
    console.error('[jobs] expireHolds failed', err);
    return 0;
  }
}
