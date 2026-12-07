import { withTransaction } from '../../config/db';

/**
 * Double-booking guard (MySQL has no range exclusion constraint):
 * every booking owns 30-minute rows in booking_slots with PRIMARY KEY (space_id, slot_start),
 * so inserting an overlapping slot fails with ER_DUP_ENTRY and the whole transaction rolls back.
 */
export async function createHold(_input: { renterId: number; spaceId: number; startsAtUtc: Date; endsAtUtc: Date }) {
  return withTransaction(async (_conn) => {
    // 1. SELECT ... FROM spaces WHERE id = ? FOR UPDATE   (validates price, min length, opening hours)
    // 2. INSERT INTO bookings (status = 'held', hold_expires_at = NOW() + 10 minutes)
    // 3. INSERT one booking_slots row per 30 minutes; catch ER_DUP_ENTRY -> 409 slot_taken
    throw new Error('not implemented');
  });
}
