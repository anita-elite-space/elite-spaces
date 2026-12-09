import { z } from 'zod';
import { CITIES, ENQUIRY_EVENT_TYPES, GIG_SELECT_MAX, GIG_STATUSES, MAX_PRICE_PER_HOUR_PAISE, TALENT_CATEGORIES } from '@elite/shared';
import { isValidDate } from '../../utils/time';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
/** Empty form fields count as "not given". */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable());
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const paise = z.number().int().min(0).max(1_000_000_000);

const gigFields = {
  title: text(5, 160),
  categories: z.array(z.enum(TALENT_CATEGORIES)).min(1, 'Choose at least one talent type').max(TALENT_CATEGORIES.length).transform((c) => [...new Set(c)]),
  eventType: z.enum(ENQUIRY_EVENT_TYPES),
  eventDate: z.string().refine(isValidDate, 'Use a date like 2027-01-15'),
  eventTime: optional(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 18:30')),
  durationMinutes: optional(z.number().int().min(15).max(24 * 60)),
  city: z.enum(CITIES),
  /** General area only (e.g. "Baner"), never the customer's exact address. */
  area: optional(text(2, 120)),
  guests: optional(z.number().int().min(1).max(100_000)),
  /** The event involves children: only police-verified talent see and apply (rules section 21). */
  involvesMinors: z.boolean(),
  budgetMinPaise: optional(paise),
  budgetMaxPaise: optional(paise),
  requirements: optional(text(1, 2000)),
  /** ISO date-time after which talent can no longer apply. */
  applyBy: z.string().datetime({ offset: true }).transform((s) => new Date(s)),
};

type DatedGig = { eventDate?: string; applyBy?: Date };
/** The event date may not be in the past, and applications must close in the future. */
const dateRules = <S extends z.ZodTypeAny>(schema: S) =>
  schema
    .refine((g: DatedGig) => !g.eventDate || g.eventDate >= todayIst(), { message: 'The event date cannot be in the past', path: ['eventDate'] })
    .refine((g: DatedGig) => !g.applyBy || g.applyBy.getTime() > Date.now(), { message: 'The apply-by time must be in the future', path: ['applyBy'] });

export const gigCreateSchema = dateRules(
  z
    .object({
      ...gigFields,
      eventTime: gigFields.eventTime.default(null),
      durationMinutes: gigFields.durationMinutes.default(null),
      area: gigFields.area.default(null),
      guests: gigFields.guests.default(null),
      involvesMinors: gigFields.involvesMinors.default(false),
      budgetMinPaise: gigFields.budgetMinPaise.default(null),
      budgetMaxPaise: gigFields.budgetMaxPaise.default(null),
      requirements: gigFields.requirements.default(null),
      /** Post it straight away, or keep it as a draft. */
      publish: z.boolean().default(false),
      matchRequestId: z.number().int().positive().nullable().default(null),
    })
    .strict(),
);

export const gigUpdateSchema = dateRules(
  z
    .object(gigFields)
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
);

export const applySchema = z
  .object({
    pricePaise: z.number().int().min(100).max(MAX_PRICE_PER_HOUR_PAISE),
    message: optional(text(1, 1000)).default(null),
    available: z.boolean(),
  })
  .strict();

export const selectSchema = z
  .object({
    items: z
      .array(z.object({ applicationId: z.number().int().positive(), note: optional(text(1, 300)).default(null) }).strict())
      .min(1, 'Choose at least one application')
      .max(GIG_SELECT_MAX, `Choose up to ${GIG_SELECT_MAX}`)
      .refine((i) => new Set(i.map((x) => x.applicationId)).size === i.length, 'Each application only once'),
  })
  .strict();

export const declineSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const adminGigQuerySchema = z.object({ status: z.enum(GIG_STATUSES).optional() });

export type GigCreateBody = z.infer<typeof gigCreateSchema>;
export type GigUpdateBody = z.infer<typeof gigUpdateSchema>;
export type ApplyBody = z.infer<typeof applySchema>;
export type SelectBody = z.infer<typeof selectSchema>;
