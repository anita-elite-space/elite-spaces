import { z } from 'zod';
import { BOOKING_STATUSES } from '@elite/shared';

const bookingId = z.string().regex(/^[0-9a-f-]{36}$/i, 'Unknown booking');

export const orderSchema = z.object({ bookingId }).strict();
export const cancelPaidSchema = z.object({ expectedRefundPaise: z.number().int().min(0) }).strict();
export const adminCancelSchema = z
  .object({
    reason: z.string().trim().min(3, 'Please give a reason').max(200),
    feeChargedTo: z.enum(['customer', 'owner']),
    /** Leave out for the full refund. */
    refundPaise: z.number().int().min(0).optional(),
  })
  .strict();
export const adminBookingsQuerySchema = z.object({
  q: z.string().trim().max(40).optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
});
