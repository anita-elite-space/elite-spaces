import { z } from 'zod';
import { CITIES } from '@elite/shared';

const name = z.string().trim().min(2).max(120);

export const localityCreateSchema = z
  .object({ name, city: z.enum(CITIES).default('Pune'), sortOrder: z.number().int().min(0).max(9999).optional() })
  .strict();

export const localityUpdateSchema = z
  .object({ name, isActive: z.boolean(), sortOrder: z.number().int().min(0).max(9999) })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const localityListQuerySchema = z.object({ city: z.enum(CITIES).optional() });

export type LocalityCreateBody = z.infer<typeof localityCreateSchema>;
export type LocalityUpdateBody = z.infer<typeof localityUpdateSchema>;
