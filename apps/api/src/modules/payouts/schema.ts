import { z } from 'zod';

const monday = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-07');
export const weekQuerySchema = z.object({ week: monday.optional() });
export const calculateSchema = z.object({ week: monday }).strict();
export const markPaidSchema = z.object({ reference: z.string().trim().min(4, 'Enter the bank reference (UTR)').max(80) }).strict();
