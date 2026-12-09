import { z } from 'zod';
import { INCIDENT_OUTCOMES, INCIDENT_STATUSES, REPORT_CATEGORIES, REPORT_SUBJECTS } from '@elite/shared';

/** Report form fields (multipart: values arrive as strings). */
export const reportSchema = z
  .object({
    category: z.enum(REPORT_CATEGORIES),
    subjectType: z.enum(REPORT_SUBJECTS),
    subjectId: z.preprocess((v) => (v === '' || v === undefined ? undefined : Number(v)), z.number().int().positive().optional()),
    description: z.string().trim().min(10, 'Please describe what happened (at least 10 characters)').max(4000),
  })
  .strict()
  .refine((r) => r.subjectType === 'general' || r.subjectId !== undefined, { message: 'Missing what the report is about', path: ['subjectId'] });

const note = z.string().trim().min(3).max(2000);

export const noteSchema = z.object({ note }).strict();
export const resolveSchema = z
  .object({ outcome: z.enum(INCIDENT_OUTCOMES), note, policeReferred: z.boolean().default(false) })
  .strict();
export const incidentQuerySchema = z.object({ status: z.enum(INCIDENT_STATUSES).optional() });

export type ReportBody = z.infer<typeof reportSchema>;
export type ResolveBody = z.infer<typeof resolveSchema>;
