import { z } from 'zod';
import { placeName } from '../../utils/placeName';

const name = placeName(120);
const city = placeName(80);

export const localityCreateSchema = z
  .object({ name, city: city.default('Pune'), sortOrder: z.number().int().min(0).max(9999).optional() })
  .strict();

export const localityUpdateSchema = z
  .object({ name, isActive: z.boolean(), sortOrder: z.number().int().min(0).max(9999) })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const localityListQuerySchema = z.object({ city: city.optional() });

export type LocalityCreateBody = z.infer<typeof localityCreateSchema>;
export type LocalityUpdateBody = z.infer<typeof localityUpdateSchema>;
