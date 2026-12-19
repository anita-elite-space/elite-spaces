import { z } from 'zod';
import {
  MAX_OWNER_DISCOUNT_PERCENT,
  CLOSE_REASONS,
  REVIEW_NOTE_MAX,
  PRICE_SLOTS,
  CANCELLATION_POLICIES,
  MAX_BOOKING_MINUTES,
  MAX_EQUIPMENT_ITEMS,
  MAX_PRICE_PER_HOUR_PAISE,
  MAX_SPACE_PHOTOS,
  MAX_SPACE_RULES,
  MIN_PRICE_PER_HOUR_PAISE,
  SLOT_MINUTES,
  SPACE_TYPES,
  ACCESS_NOTE_MAX,
  MAX_AREA_SQFT,
  MAX_SPACE_CAPACITY,
  MIN_AREA_SQFT,
  OWNER_BOOKING_TABS,
} from '@elite/shared';
import { hhmmToMinutes } from '../../utils/time';
import { placeName } from '../../utils/placeName';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const isoDate = z.string().datetime({ offset: true }).transform((s) => new Date(s));

export const onboardSchema = z.object({ name: text(2, 120) }).strict();

const spaceFields = {
  name: text(3, 160),
  description: text(0, 5000).nullable(),
  /** "Key and entry": how customers get in (no contact details; checked in the service). */
  accessNote: text(0, ACCESS_NOTE_MAX).nullable(),
  /** Main activity. Optional when activities is sent (then it is the first activity). */
  spaceType: z.enum(SPACE_TYPES),
  /** Every activity the space suits (tick boxes), at least one. */
  activities: z.array(z.enum(SPACE_TYPES)).min(1, 'Tick at least one activity').max(SPACE_TYPES.length).transform((a) => [...new Set(a)]),
  areaSqft: z.number().int().min(MIN_AREA_SQFT, `The carpet area must be at least ${MIN_AREA_SQFT} sq ft`).max(MAX_AREA_SQFT).nullable(),
  capacity: z.number().int().min(1, 'Seats at least 1 person').max(MAX_SPACE_CAPACITY).nullable(),
  /** Any city in India (the website fills it from the pincode; owners may change it). */
  city: placeName(80),
  /** Area name: one of our areas or a new one (added to Admin → Areas when the space is published). */
  locality: placeName(120),
  address: text(5, 255),
  /** 6-digit pincode; the website fills city and area from it. */
  pincode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit pincode').nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  pricePerHourPaise: z.number().int().min(MIN_PRICE_PER_HOUR_PAISE).max(MAX_PRICE_PER_HOUR_PAISE),
  minBookingMinutes: z.number().int().min(SLOT_MINUTES).max(MAX_BOOKING_MINUTES).multipleOf(SLOT_MINUTES),
  /** Cleaning time after every booking: at least 15 minutes. */
  bufferMinutes: z.number().int().min(15, 'Allow at least 15 minutes for cleaning').max(240).multipleOf(15),
  instantBook: z.boolean(),
  cancellationPolicy: z.enum(CANCELLATION_POLICIES),
};

export const spaceCreateSchema = z
  .object({
    ...spaceFields,
    spaceType: spaceFields.spaceType.optional(),
    activities: spaceFields.activities.optional(),
    areaSqft: spaceFields.areaSqft.default(null),
    capacity: spaceFields.capacity.default(null),
    city: spaceFields.city.default('Pune'),
    description: spaceFields.description.default(null),
    accessNote: spaceFields.accessNote.default(null),
    pincode: spaceFields.pincode.default(null),
    lat: spaceFields.lat.default(null),
    lng: spaceFields.lng.default(null),
    minBookingMinutes: spaceFields.minBookingMinutes.default(60),
    bufferMinutes: spaceFields.bufferMinutes.default(15),
    instantBook: spaceFields.instantBook.default(true),
    cancellationPolicy: spaceFields.cancellationPolicy.default('moderate'),
  })
  .strict();

export const spaceUpdateSchema = z
  .object(spaceFields)
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

/** Owners never send a price, the cancellation policy or the shortest booking: Elite Spaces sets them (admins only; new spaces start at 1 hour). */
/** acceptTerms: the owner ticked "I accept the space owner terms" in Details (recorded with OWNER_TERMS_VERSION). */
const acceptTerms = z.literal(true).optional();
export const ownerSpaceCreateSchema = spaceCreateSchema.omit({ pricePerHourPaise: true, cancellationPolicy: true, minBookingMinutes: true }).extend({ acceptTerms });
export const ownerSpaceUpdateSchema = z
  .object(spaceFields)
  .omit({ pricePerHourPaise: true, cancellationPolicy: true, minBookingMinutes: true })
  .extend({ acceptTerms })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

/** Local time "HH:MM" on a 30-minute boundary. */
const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$|^24:00$/, 'Use a time like 07:30');

export const hoursSchema = z
  .object({
    hours: z
      .array(z.object({ weekday: z.number().int().min(0).max(6), open: localTime, close: localTime }).strict())
      .max(21),
  })
  .strict()
  .superRefine(({ hours }, ctx) => {
    hours.forEach((h, i) => {
      if (hhmmToMinutes(h.close) <= hhmmToMinutes(h.open)) {
        ctx.addIssue({ code: 'custom', message: 'close must be after open', path: ['hours', i, 'close'] });
      }
    });
    for (let a = 0; a < hours.length; a++) {
      for (let b = a + 1; b < hours.length; b++) {
        const x = hours[a];
        const y = hours[b];
        if (x.weekday === y.weekday && hhmmToMinutes(x.open) < hhmmToMinutes(y.close) && hhmmToMinutes(y.open) < hhmmToMinutes(x.close)) {
          ctx.addIssue({ code: 'custom', message: 'Opening hours on the same day overlap', path: ['hours', b] });
        }
      }
    }
  });

/** New photo order: every photo id of the studio, first = cover. */
export const photoOrderSchema = z
  .object({ ids: z.array(z.number().int().positive()).min(1).max(MAX_SPACE_PHOTOS) })
  .strict();

export const equipmentSchema = z
  .object({
    equipment: z
      .array(z.object({ name: text(1, 120), quantity: z.number().int().min(1).max(999).default(1) }).strict())
      .max(MAX_EQUIPMENT_ITEMS),
  })
  .strict();

/** Owner's expected earnings per slot. Whole paise; Rs 100 to Rs 1,00,000; discount 0-50 %. One entry per slot. */
export const ownerRatesSchema = z
  .object({
    rates: z
      .array(
        z.object({
          slot: z.enum(PRICE_SLOTS),
          expectedPaise: z.number().int().min(10_000).max(10_000_000),
          maxDiscountPercent: z.number().int().min(0).max(MAX_OWNER_DISCOUNT_PERCENT),
        }).strict(),
      )
      .max(PRICE_SLOTS.length)
      .refine((r) => new Set(r.map((x) => x.slot)).size === r.length, { message: 'Each slot can be given once' }),
    /** The owner ticked "I accept the Pricing & offers terms" (required to save rates). */
    acceptPricingTerms: z.literal(true, { errorMap: () => ({ message: 'Please accept the Pricing & offers terms' }) }),
  })
  .strict();

/** "Send for review" with an optional note for our team. */
export const submitSchema = z
  .object({
    note: text(1, REVIEW_NOTE_MAX).optional(),
    /** The owner accepts the Cleaning & readiness terms (OWNER_TERMS_VERSION). */
    acceptTerms: z.literal(true).optional(),
    /** "I agree that all the documents I provided are correct" (verification documents go with the space). */
    declaration: z.literal(true).optional(),
  })
  .strict();
/** Owner asks to close a space for good. */
export const closeSchema = z.object({ reason: z.enum(CLOSE_REASONS), note: text(1, 500).optional() }).strict();

/** A note to our team about a space, at any time. */
export const reviewNoteSchema = z.object({ note: text(1, REVIEW_NOTE_MAX) }).strict();

export const rulesSchema = z.object({ rules: z.array(text(1, 255)).max(MAX_SPACE_RULES) }).strict();

export const blockSchema = z
  .object({ startsAt: isoDate, endsAt: isoDate, reason: text(1, 190).nullish() })
  .strict()
  .refine((b) => b.endsAt > b.startsAt, { message: 'endsAt must be after startsAt', path: ['endsAt'] })
  .refine((b) => b.endsAt.getTime() > Date.now(), { message: 'The block must end in the future', path: ['endsAt'] })
  .refine((b) => b.endsAt.getTime() - b.startsAt.getTime() <= 90 * 86_400_000, {
    message: 'A block can be at most 90 days long',
    path: ['endsAt'],
  });

export const ownerBookingsQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    spaceId: z.coerce.number().int().positive().optional(),
  })
  .transform((q) => {
    const from = q.from ?? new Date(Date.now() - 7 * 86_400_000);
    const to = q.to ?? new Date(from.getTime() + 67 * 86_400_000);
    return { from, to, spaceId: q.spaceId };
  })
  .refine((q) => q.to > q.from && q.to.getTime() - q.from.getTime() <= 120 * 86_400_000, {
    message: 'Use a range of up to 120 days',
    path: ['to'],
  });

export const ownerBookingTabSchema = z.object({ tab: z.enum(OWNER_BOOKING_TABS).default('requests') });
export const declineSchema = z.object({ reason: z.string().trim().min(3, 'Please give a short reason').max(200) }).strict();
export type OwnerBookingTab = (typeof OWNER_BOOKING_TABS)[number];

export const idParam = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export type OnboardBody = z.infer<typeof onboardSchema>;
export type SpaceCreateBody = z.infer<typeof spaceCreateSchema>;
export type SpaceUpdateBody = z.infer<typeof spaceUpdateSchema>;
export type OwnerSpaceCreateBody = z.infer<typeof ownerSpaceCreateSchema>;
export type OwnerSpaceUpdateBody = z.infer<typeof ownerSpaceUpdateSchema>;
export type HoursBody = z.infer<typeof hoursSchema>;
export type EquipmentBody = z.infer<typeof equipmentSchema>;
export type RulesBody = z.infer<typeof rulesSchema>;
export type OwnerRatesBody = z.infer<typeof ownerRatesSchema>;
export type BlockBody = z.infer<typeof blockSchema>;
export type OwnerBookingsQuery = z.infer<typeof ownerBookingsQuerySchema>;
