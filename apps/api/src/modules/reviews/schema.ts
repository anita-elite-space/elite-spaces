import { z } from 'zod';
import { REVIEW_COMMENT_MAX } from '@elite/shared';

export const reviewSchema = z
  .object({
    bookingId: z.string().regex(/^[0-9a-f-]{36}$/i, 'Unknown booking'),
    rating: z.number().int().min(1, 'Choose 1 to 5 stars').max(5, 'Choose 1 to 5 stars'),
    comment: z
      .string()
      .trim()
      .max(REVIEW_COMMENT_MAX, `Up to ${REVIEW_COMMENT_MAX} characters`)
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .strict();

export const hideReviewSchema = z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(255) }).strict();
export const adminReviewsQuerySchema = z.object({ hidden: z.enum(['yes', 'no']).optional() });

export type ReviewBody = z.infer<typeof reviewSchema>;
