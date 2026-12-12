import { z } from 'zod';
import { DISPUTE_ISSUES, DISPUTE_STATUSES } from '@elite/shared';

/** Multipart text fields of a customer report (photos come as files). */
export const reportSchema = z.object({
  issue: z.enum(DISPUTE_ISSUES),
  note: z.string().trim().max(1000).optional().transform((v) => (v ? v : undefined)),
});
export const ownerReplySchema = z.object({ reply: z.string().trim().min(3, 'Please write your reply').max(1000) });
export const decideSchema = z
  .object({
    decision: z.enum(['uphold', 'partial', 'reject']),
    refundPaise: z.number().int().positive().optional(),
    note: z.string().trim().min(3, 'Please give a reason both sides will see').max(500),
  })
  .strict()
  .refine((b) => b.decision !== 'partial' || b.refundPaise !== undefined, { message: 'Enter the refund amount', path: ['refundPaise'] });
export const disputeListSchema = z.object({ status: z.enum(DISPUTE_STATUSES).optional() });
