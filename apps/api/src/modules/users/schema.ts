import { z } from 'zod';
import { LANGUAGES } from '@elite/shared';

/** Empty form fields mean "remove". */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable());

export const profileUpdateSchema = z
  .object({
    name: optional(z.string().trim().min(2).max(120)),
    email: optional(z.string().trim().max(190).email()),
    language: z.enum(LANGUAGES),
  })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const deleteAccountSchema = z
  .object({ confirm: z.literal('DELETE', { errorMap: () => ({ message: 'Type DELETE to confirm' }) }) })
  .strict();

export const conductSchema = z.object({ version: z.string().max(40) }).strict();

export type ProfileUpdateBody = z.infer<typeof profileUpdateSchema>;
