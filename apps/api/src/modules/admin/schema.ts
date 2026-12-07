import { z } from 'zod';
import { ADMIN_PERMISSIONS, SPACE_STATUSES } from '@elite/shared';
import { phoneSchema } from '../auth/schema';
import { spaceCreateSchema } from '../owner/schema';

export const adminSpacesQuerySchema = z.object({
  status: z.enum(SPACE_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const reasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

/** Admin creates a studio on behalf of an owner (always starts as a draft). */
export const adminSpaceCreateSchema = spaceCreateSchema.extend({ ownerId: z.number().int().positive() });

export const ownerSearchSchema = z.object({ q: z.string().trim().max(100).optional() });

export const ownerCreateSchema = z.object({ phone: phoneSchema, name: z.string().trim().min(2).max(120) }).strict();

const permissions = z.array(z.enum(ADMIN_PERMISSIONS)).max(ADMIN_PERMISSIONS.length).transform((p) => [...new Set(p)]);

export const adminCreateSchema = z
  .object({ phone: phoneSchema, name: z.string().trim().min(2).max(120).optional(), permissions })
  .strict();

export const permissionsSchema = z.object({ permissions }).strict();

export type AdminSpacesQuery = z.infer<typeof adminSpacesQuerySchema>;
export type AdminSpaceCreateBody = z.infer<typeof adminSpaceCreateSchema>;
export type OwnerCreateBody = z.infer<typeof ownerCreateSchema>;
export type AdminCreateBody = z.infer<typeof adminCreateSchema>;
