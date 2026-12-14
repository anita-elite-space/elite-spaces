import { z } from 'zod';
import { MAX_BOOKING_MINUTES, SLOT_MINUTES } from '@elite/shared';

export const holdSchema = z
  .object({
    spaceId: z.number().int().positive(),
    /** ISO 8601 with offset, e.g. "2027-01-15T04:30:00Z" or "2027-01-15T10:00:00+05:30". */
    startsAt: z
      .string()
      .datetime({ offset: true })
      .transform((s) => new Date(s)),
    durationMinutes: z.number().int().min(SLOT_MINUTES).max(MAX_BOOKING_MINUTES).multipleOf(SLOT_MINUTES),
    /** "I'm responsible for any damage to the space or equipment during my booking" (required). */
    acceptDamageTerms: z.literal(true, { errorMap: () => ({ message: 'Please accept responsibility for damage during your booking' }) }),
  })
  .strict();

export const bookingIdSchema = z.string().uuid();

export type HoldBody = z.infer<typeof holdSchema>;
