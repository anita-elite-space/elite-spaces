import { z } from 'zod';
import { ENQUIRY_EVENT_TYPES, MATCH_SHORTLIST_MAX, MATCH_STATUSES, TALENT_CATEGORIES, TALENT_CITIES } from '@elite/shared';
import { isValidDate } from '../../utils/time';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
/** Empty form fields count as "not given". */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable()).optional();
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const paise = z.number().int().min(0).max(1_000_000_000);

/** The customer's event brief. */
export const matchBriefSchema = z
  .object({
    categories: z.array(z.enum(TALENT_CATEGORIES)).min(1, 'Choose what kind of talent you need').max(TALENT_CATEGORIES.length)
      .transform((c) => [...new Set(c)]),
    eventType: z.enum(ENQUIRY_EVENT_TYPES),
    eventDate: z.string().refine(isValidDate, 'Use a date like 2027-01-15'),
    eventTime: optional(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 18:30')),
    durationMinutes: optional(z.number().int().min(15).max(24 * 60)),
    city: z.enum(TALENT_CITIES),
    venue: optional(text(2, 255)),
    guests: optional(z.number().int().min(1).max(100_000)),
    /** The event involves children: only police-verified talent can be shortlisted (rules section 21). */
    involvesMinors: z.boolean().default(false),
    budgetMinPaise: optional(paise),
    budgetMaxPaise: optional(paise),
    style: optional(text(2, 255)),
    mood: optional(text(2, 255)),
    notes: optional(text(1, 1000)),
  })
  .strict()
  .refine((b) => b.eventDate >= todayIst(), { message: 'The event date cannot be in the past', path: ['eventDate'] })
  .refine((b) => b.budgetMinPaise == null || b.budgetMaxPaise == null || b.budgetMaxPaise >= b.budgetMinPaise, {
    message: 'The highest budget must not be below the lowest',
    path: ['budgetMaxPaise'],
  });

export const pickSchema = z.object({ talentId: z.number().int().positive() }).strict();
export const moreOptionsSchema = z.object({ comment: text(3, 500) }).strict();

export const shortlistSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            talentId: z.number().int().positive(),
            note: optional(text(1, 300)),
            availabilityConfirmed: z.boolean().default(false),
          })
          .strict(),
      )
      .min(1, 'Choose at least one talent')
      .max(MATCH_SHORTLIST_MAX, `Choose up to ${MATCH_SHORTLIST_MAX} talents`)
      .refine((items) => new Set(items.map((i) => i.talentId)).size === items.length, 'Each talent only once'),
  })
  .strict();

export const closeSchema = z.object({ reason: text(3, 500) }).strict();
export const adminMatchQuerySchema = z.object({ status: z.enum(MATCH_STATUSES).optional() });

export type MatchBriefBody = z.infer<typeof matchBriefSchema>;
export type ShortlistBody = z.infer<typeof shortlistSchema>;
