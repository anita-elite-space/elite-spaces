import { z } from 'zod';
import { ID_TYPES, SOCIAL_PLATFORMS } from '@elite/shared';

const reason = z.string().trim().min(3).max(500);

/** Text fields sent with the ID upload (multipart form fields arrive as strings). */
export const kycFieldsSchema = z
  .object({
    idType: z.enum(ID_TYPES),
    /** Only the last 4 characters of the ID number. Never the full number. */
    idLast4: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}$/, 'Enter only the last 4 characters of your ID number'),
  })
  .strict();

export const socialSchema = z
  .object({
    platform: z.enum(SOCIAL_PLATFORMS),
    handle: z
      .string()
      .trim()
      .transform((h) => h.replace(/^@/, ''))
      .pipe(z.string().regex(/^[A-Za-z0-9._-]{2,30}$/, 'Enter just your handle, like nehagrooves')),
  })
  .strict();

export const decisionSchema = z
  .object({ decision: z.enum(['approve', 'reject']), reason })
  .strict();

/** Admin approves ID offline (e.g. for an admin-created profile with no uploads): type and last 4 are recorded. */
export const kycDecisionSchema = decisionSchema
  .extend({
    idType: z.enum(ID_TYPES).optional(),
    idLast4: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4}$/).optional(),
  })
  .strict();

export type KycFields = z.infer<typeof kycFieldsSchema>;
export type SocialBody = z.infer<typeof socialSchema>;
export type KycDecision = z.infer<typeof kycDecisionSchema>;
export type Decision = z.infer<typeof decisionSchema>;
