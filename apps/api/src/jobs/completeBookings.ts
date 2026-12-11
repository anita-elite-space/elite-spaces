// Job (every 15 minutes): paid, confirmed bookings whose end time has passed become 'completed'.
// Completed bookings can be reviewed and are counted in the weekly owner payout.
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { audit } from '../utils/audit';

export async function completeBookings(): Promise<number> {
  const [due] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM bookings WHERE status = 'confirmed' AND ends_at <= UTC_TIMESTAMP() LIMIT 500",
  );
  let count = 0;
  for (const row of due) {
    const done = await withTransaction(async (conn) => {
      const [res] = await conn.execute<ResultSetHeader>(
        "UPDATE bookings SET status = 'completed' WHERE id = ? AND status = 'confirmed' AND ends_at <= UTC_TIMESTAMP()",
        [row.id],
      );
      if (res.affectedRows === 0) return false;
      await audit(conn, null, 'booking_completed', 'booking', Number(row.id));
      return true;
    });
    if (done) count += 1;
  }
  return count;
}
