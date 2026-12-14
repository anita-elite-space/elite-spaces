import { z } from 'zod';
import { DAMAGE_STATUSES } from '@elite/shared';

/** Owner's report (multipart text fields; photos and bill come as files). Amount in whole rupees. */
export const reportSchema = z.object({
  description: z.string().trim().min(10, 'Please describe what was damaged').max(1000),
  amountRupees: z.coerce.number().int('Whole rupees only').positive(),
});
/** Customer's reply (multipart). */
export const respondSchema = z.object({
  response: z.enum(['accept', 'dispute']),
  note: z.string().trim().max(1000).optional().transform((v) => (v ? v : undefined)),
});
export const forwardSchema = z.object({
  message: z.string().trim().min(10, 'Write a short message for the customer').max(1000),
  sharedFileIds: z.array(z.number().int().positive()).max(10).default([]),
}).strict();
export const rejectSchema = z.object({ note: z.string().trim().min(3).max(500) }).strict();
export const decideSchema = z
  .object({ liable: z.boolean(), amountPaise: z.number().int().positive().optional(), note: z.string().trim().min(3, 'Give a reason both sides will see').max(500) })
  .strict()
  .refine((b) => !b.liable || b.amountPaise !== undefined, { message: 'Enter the amount', path: ['amountPaise'] });
export const listSchema = z.object({ status: z.enum(DAMAGE_STATUSES).optional() });
