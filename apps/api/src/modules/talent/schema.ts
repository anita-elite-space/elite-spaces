import { z } from 'zod';
import {
  ENQUIRY_EVENT_TYPES,
  ENQUIRY_STATUSES,
  EVENT_TYPES,
  CITIES,
  MAX_PRICE_PER_HOUR_PAISE,
  MAX_TEAM_SIZE,
  MAX_EMERGENCY_CONTACTS,
  MAX_TALENT_VIDEOS,
  TALENT_BADGES,
  TALENT_CATEGORIES,
  TALENT_CITIES,
  TALENT_AGREEMENT_VERSION,
  TALENT_STATUSES,
} from '@elite/shared';
import { phoneSchema } from '../auth/schema';
import { isValidDate } from '../../utils/time';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const httpsUrl = z.string().trim().max(500).url().startsWith('https://', 'Links must start with https://');
/** Empty strings from forms count as "not given". */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable());
/** A single given name: letters, spaces inside are not allowed (no surname). */
const firstName = z.string().trim().min(2).max(60).regex(/^[\p{L}][\p{L}'.-]*$/u, 'First name only (one word, no surname)');
const reason = text(3, 500);

// ---------------------------------------------------------------- public

export const talentSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(TALENT_CATEGORIES).optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
  city: z.enum(TALENT_CITIES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(24),
});

const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** "I'm interested" request (rules section 8.1). */
export const enquirySchema = z
  .object({
    eventType: z.enum(ENQUIRY_EVENT_TYPES),
    eventDate: z.string().refine(isValidDate, 'Use a date like 2027-01-15'),
    eventTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 18:30'),
    durationMinutes: z.number().int().min(15).max(24 * 60),
    city: z.enum(TALENT_CITIES),
    venue: optional(text(2, 255)).optional(),
    guests: optional(z.number().int().min(1).max(100_000)).optional(),
    /** The event involves children: only police-verified talent (rules section 21). */
    involvesMinors: z.boolean().default(false),
    budgetPaise: optional(z.number().int().min(0).max(1_000_000_000)).optional(),
    message: optional(text(1, 1000)).optional(),
  })
  .strict()
  .refine((b) => b.eventDate >= todayIst(), { message: 'The event date cannot be in the past', path: ['eventDate'] });

// ---------------------------------------------------------------- admin

const talentFields = {
  /** Full legal name. Admin-only, never public. */
  legalName: text(2, 120),
  stageName: optional(text(2, 80)),
  firstName,
  category: z.enum(TALENT_CATEGORIES),
  city: z.enum(TALENT_CITIES),
  headline: text(5, 160),
  bio: optional(text(1, 5000)),
  experienceYears: optional(z.number().int().min(0).max(80)),
  languages: optional(text(1, 255)),
  eventTypes: z.array(z.enum(EVENT_TYPES)).max(EVENT_TYPES.length).transform((e) => [...new Set(e)]),
  startingPricePaise: optional(z.number().int().min(0).max(MAX_PRICE_PER_HOUR_PAISE)),
  resumeUrl: optional(httpsUrl),
  contactPhone: optional(phoneSchema),
  contactEmail: optional(z.string().trim().max(190).email()),
  styles: optional(text(2, 255)),
  travelCities: z.array(z.enum(TALENT_CITIES)).max(TALENT_CITIES.length).transform((c) => [...new Set(c)]),
  priceMaxPaise: optional(z.number().int().min(0).max(MAX_PRICE_PER_HOUR_PAISE)),
  teamSize: z.number().int().min(1).max(MAX_TEAM_SIZE),
  pastEvents: optional(text(1, 3000)),
  /** The talent agreed to be listed publicly (DPDP Act). Required before verifying. */
  consent: z.boolean(),
};

const priceRangeOk = (b: { startingPricePaise?: number | null; priceMaxPaise?: number | null }) =>
  b.startingPricePaise == null || b.priceMaxPaise == null || b.priceMaxPaise >= b.startingPricePaise;
const priceRangeMessage = { message: 'The highest price must not be below the starting price', path: ['priceMaxPaise'] };

export const talentCreateSchema = z
  .object({
    ...talentFields,
    stageName: talentFields.stageName.default(null),
    bio: talentFields.bio.default(null),
    experienceYears: talentFields.experienceYears.default(null),
    languages: talentFields.languages.default(null),
    eventTypes: talentFields.eventTypes.default([]),
    startingPricePaise: talentFields.startingPricePaise.default(null),
    resumeUrl: talentFields.resumeUrl.default(null),
    contactPhone: talentFields.contactPhone.default(null),
    contactEmail: talentFields.contactEmail.default(null),
    styles: talentFields.styles.default(null),
    travelCities: talentFields.travelCities.default([]),
    priceMaxPaise: talentFields.priceMaxPaise.default(null),
    teamSize: talentFields.teamSize.default(1),
    pastEvents: talentFields.pastEvents.default(null),
  })
  .strict()
  .refine(priceRangeOk, priceRangeMessage);

// ---------------------------------------------------------------- talent's own profile (self-onboarding)

/**
 * What a talent may write about themselves. Not included on purpose: contactPhone (their verified login phone is used) and consent
 * (given by accepting the Talent Agreement on submit).
 */
const { contactPhone: _phone, consent: _consent, ...selfFields } = talentFields;

export const myTalentCreateSchema = z
  .object({
    ...selfFields,
    stageName: selfFields.stageName.default(null),
    bio: selfFields.bio.default(null),
    experienceYears: selfFields.experienceYears.default(null),
    languages: selfFields.languages.default(null),
    eventTypes: selfFields.eventTypes.default([]),
    startingPricePaise: selfFields.startingPricePaise.default(null),
    priceMaxPaise: selfFields.priceMaxPaise.default(null),
    resumeUrl: selfFields.resumeUrl.default(null),
    contactEmail: selfFields.contactEmail.default(null),
    styles: selfFields.styles.default(null),
    travelCities: selfFields.travelCities.default([]),
    teamSize: selfFields.teamSize.default(1),
    pastEvents: selfFields.pastEvents.default(null),
  })
  .strict()
  .refine(priceRangeOk, priceRangeMessage);

export const myTalentUpdateSchema = z
  .object(selfFields)
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const myTalentSubmitSchema = z
  .object({
    acceptAgreement: z.literal(true, { errorMap: () => ({ message: 'Please accept the Talent Agreement' }) }),
    agreementVersion: z.literal(TALENT_AGREEMENT_VERSION, {
      errorMap: () => ({ message: 'The Talent Agreement has changed. Please reload the page and read it again.' }),
    }),
  })
  .strict();

export type MyTalentCreateBody = z.infer<typeof myTalentCreateSchema>;
export type MyTalentUpdateBody = z.infer<typeof myTalentUpdateSchema>;

export const talentUpdateSchema = z
  .object(talentFields)
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const talentVideosSchema = z
  .object({
    videos: z.array(z.object({ url: httpsUrl, title: optional(text(1, 160)).optional() }).strict()).max(MAX_TALENT_VIDEOS),
  })
  .strict();

/** Status actions. Those that turn a profile down or off need a reason (recorded in audit_log). */
export const TALENT_ACTIONS = ['submit', 'start_review', 'verify', 'request_changes', 'reject', 'suspend', 'reinstate', 'block'] as const;
export const ACTIONS_NEEDING_REASON = ['request_changes', 'reject', 'suspend', 'block'] as const;

export const talentActionSchema = z
  .object({ reason: optional(reason).optional() })
  .strict();

export const badgeSchema = z.object({ badge: z.enum(TALENT_BADGES), reason }).strict();

export const adminTalentQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(TALENT_STATUSES).optional(),
});

export const enquiryQuerySchema = z.object({ status: z.enum(ENQUIRY_STATUSES).optional() });

export const enquiryUpdateSchema = z
  .object({ status: z.enum(ENQUIRY_STATUSES), adminNote: optional(text(1, 500)) })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export type TalentSearchQuery = z.infer<typeof talentSearchSchema>;
export type EnquiryBody = z.infer<typeof enquirySchema>;
export type TalentCreateBody = z.infer<typeof talentCreateSchema>;
export type TalentUpdateBody = z.infer<typeof talentUpdateSchema>;
export type TalentVideosBody = z.infer<typeof talentVideosSchema>;
export type AdminTalentQuery = z.infer<typeof adminTalentQuerySchema>;
export type EnquiryUpdateBody = z.infer<typeof enquiryUpdateSchema>;
export type TalentAction = (typeof TALENT_ACTIONS)[number];

// ---------------------------------------------------------------- safety basics (rules section 21)

export const emergencyContactsSchema = z
  .object({
    contacts: z
      .array(
        z
          .object({
            name: text(2, 120),
            relation: text(2, 60),
            phone: phoneSchema,
          })
          .strict(),
      )
      .min(1, 'Add at least one emergency contact')
      .max(MAX_EMERGENCY_CONTACTS),
  })
  .strict();

export const policeSchema = z
  .object({
    verifiedUntil: z.string().refine(isValidDate, 'Use a date like 2027-12-31'),
    note: text(3, 500),
  })
  .strict()
  .refine((b) => b.verifiedUntil > new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10), {
    message: 'The expiry date must be in the future',
    path: ['verifiedUntil'],
  });

export const policeRemoveSchema = z.object({ note: text(3, 500) }).strict();
