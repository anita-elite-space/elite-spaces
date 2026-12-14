import { z } from 'zod';
import { ADMIN_PERMISSIONS, MAX_DEPOSIT_PAISE, PRICE_SLOTS, REVIEW_NOTE_MAX, SEND_BACK_REASONS, SPACE_STATUSES } from '@elite/shared';
import { phoneSchema } from '../auth/schema';
import { spaceCreateSchema } from '../owner/schema';

/** Customer prices by slot (paise). Slots left out use the base price per hour. */
export const customerPricesSchema = z
  .object({
    prices: z
      .array(z.object({ slot: z.enum(PRICE_SLOTS), pricePaise: z.number().int().min(10_000).max(10_000_000) }).strict())
      .max(PRICE_SLOTS.length)
      .refine((p) => new Set(p.map((x) => x.slot)).size === p.length, { message: 'Each slot can be given once' }),
    /** Refundable deposit for this space (0 = none). */
    depositPaise: z.number().int().min(0).max(MAX_DEPOSIT_PAISE).optional(),
  })
  .strict();
export type CustomerPricesBody = z.infer<typeof customerPricesSchema>;

export const adminSpacesQuerySchema = z.object({
  status: z.enum(SPACE_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/** Send back to the owner: tick-box reasons and/or a note (at least one). */
export const sendBackSchema = z
  .object({
    reasons: z.array(z.enum(SEND_BACK_REASONS)).max(SEND_BACK_REASONS.length).default([]),
    reason: z.string().trim().max(REVIEW_NOTE_MAX).optional(),
  })
  .strict()
  .refine((b) => b.reasons.length > 0 || (b.reason ?? '').length >= 3, { message: 'Tick a reason or write what to fix', path: ['reason'] });

export const reasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

/** Admin creates a studio on behalf of an owner (always starts as a draft). */
export const adminSpaceCreateSchema = spaceCreateSchema.extend({ ownerId: z.number().int().positive(), pricePerHourPaise: spaceCreateSchema.shape.pricePerHourPaise.optional() });

export const ownerSearchSchema = z.object({ q: z.string().trim().max(100).optional() });

export const ownerCreateSchema = z.object({ phone: phoneSchema, name: z.string().trim().min(2).max(120) }).strict();

const permissions = z.array(z.enum(ADMIN_PERMISSIONS)).max(ADMIN_PERMISSIONS.length).transform((p) => [...new Set(p)]);

const roleIds = z.array(z.number().int().positive()).max(30).transform((r) => [...new Set(r)]);

export const adminCreateSchema = z
  .object({ phone: phoneSchema, name: z.string().trim().min(2).max(120).optional(), roleIds: roleIds.default([]), permissions: permissions.default([]) })
  .strict();

export const permissionsSchema = z.object({ permissions }).strict();
/** A person's roles and extra screen permissions. */
export const accessSchema = z.object({ roleIds, permissions }).strict();

const roleName = z.string().trim().min(2).max(80);
export const roleCreateSchema = z
  .object({ name: roleName, description: z.string().trim().max(255).nullable().optional(), permissions: permissions.refine((p) => p.length > 0, 'Choose at least one screen') })
  .strict();
export const roleUpdateSchema = z
  .object({ name: roleName.optional(), description: z.string().trim().max(255).nullable().optional(), permissions: permissions.optional() })
  .strict();

export type AdminSpacesQuery = z.infer<typeof adminSpacesQuerySchema>;
export type AdminSpaceCreateBody = z.infer<typeof adminSpaceCreateSchema>;
export type OwnerCreateBody = z.infer<typeof ownerCreateSchema>;
export type AdminCreateBody = z.infer<typeof adminCreateSchema>;
