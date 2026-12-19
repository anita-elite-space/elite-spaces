import { z } from 'zod';
import { MAX_SPACE_CAPACITY, SPACE_TYPES } from '@elite/shared';
import { placeName } from '../../utils/placeName';
import { hhmmToMinutes, isValidDate } from '../../utils/time';

const localDate = z.string().refine(isValidDate, 'Use a date like 2027-01-15');
/** Local time on a 30-minute boundary, "HH:MM". */
const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$|^24:00$/, 'Use a time like 18:30');

export const searchQuerySchema = z
  .object({
    city: placeName(80).optional(),
    locality: z.string().trim().min(1).max(120).optional(),
    pincode: z.string().regex(/^\d{6}$/, 'Enter a 6-digit pincode').optional(),
    type: z.enum(SPACE_TYPES).optional(),
    /** Number of guests: only spaces that seat at least this many people. */
    guests: z.coerce.number().int().min(1).max(MAX_SPACE_CAPACITY).optional(),
    minPricePaise: z.coerce.number().int().min(0).optional(),
    maxPricePaise: z.coerce.number().int().min(0).optional(),
    date: localDate.optional(),
    startTime: localTime.optional(),
    endTime: localTime.optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .superRefine((q, ctx) => {
    const timeFields = [q.date, q.startTime, q.endTime].filter(Boolean).length;
    if (timeFields !== 0 && timeFields !== 3) {
      ctx.addIssue({ code: 'custom', message: 'date, startTime and endTime must be given together', path: ['date'] });
    }
    if (q.startTime && q.endTime && hhmmToMinutes(q.endTime) <= hhmmToMinutes(q.startTime)) {
      ctx.addIssue({ code: 'custom', message: 'endTime must be after startTime', path: ['endTime'] });
    }
    if (q.minPricePaise !== undefined && q.maxPricePaise !== undefined && q.minPricePaise > q.maxPricePaise) {
      ctx.addIssue({ code: 'custom', message: 'minPricePaise must not exceed maxPricePaise', path: ['minPricePaise'] });
    }
  });

export const availabilityQuerySchema = z.object({ date: localDate });

/** Numeric id or URL slug. */
export const spaceRefSchema = z.union([
  z.string().regex(/^\d{1,12}$/).transform((s) => ({ id: Number(s) })),
  z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(190).transform((s) => ({ slug: s })),
]);

export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type SpaceRef = z.infer<typeof spaceRefSchema>;
