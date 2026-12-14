import { z } from 'zod';
import { OWNERSHIP_TYPES, PROPERTY_CHECKLIST, PROPERTY_DOC_KINDS, PROPERTY_ID_TYPES, PROPERTY_REASONS, PROPERTY_VERIFICATION_STATUSES, SEND_BACK_REASONS } from '@elite/shared';
import { isValidDate } from '../../utils/time';

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
/** Multipart text fields sent with the owner's documents. */
export const docFieldsSchema = z.object({
  idType: z.enum(PROPERTY_ID_TYPES).optional().or(z.literal('').transform(() => undefined)),
  idLast4: z.string().trim().regex(/^\d{4}$|^[A-Za-z0-9]{4}$/, 'Enter the last 4 characters of the ID number').optional().or(z.literal('').transform(() => undefined)),
  ownership: z.enum(OWNERSHIP_TYPES).optional().or(z.literal('').transform(() => undefined)),
  /** Which document a single uploaded "file" is (dropdown on the website). */
  kind: z.enum(PROPERTY_DOC_KINDS).optional().or(z.literal('').transform(() => undefined)),
});
/** Multipart fields of the admin's checklist + site visit form. checklist may arrive once or several times. */
export const reviewSchema = z.object({
  checklist: z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.enum(PROPERTY_CHECKLIST))),
  visitDate: z.string().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || isValidDate(v), 'Use a date like 2026-12-31'),
  visitBy: optionalText(120),
  visitNotes: optionalText(1000),
});
export const decideSchema = z
  .object({
    decision: z.enum(['verify', 'send_back']),
    reasons: z.array(z.enum(PROPERTY_REASONS)).optional(),
    /** BG team sending a space back to the owner: what to change in the space itself. */
    spaceReasons: z.array(z.enum(SEND_BACK_REASONS)).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
/** "Send for verification": the owner declares the documents are correct. */
export const submitSchema = z
  .object({ declaration: z.literal(true, { errorMap: () => ({ message: 'Please confirm that all the documents are correct' }) }) })
  .strict();
export const listSchema = z.object({ status: z.enum(PROPERTY_VERIFICATION_STATUSES).optional() });
