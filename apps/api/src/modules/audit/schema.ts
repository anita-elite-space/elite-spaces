import { z } from 'zod';
import { AUDIT_AREA_KEYS, OWNER_ACTIVITY_TYPES } from '@elite/shared';
import { isValidDate } from '../../utils/time';

const date = z.string().refine(isValidDate, 'Use a date like 2026-12-31').optional();
const id = z.coerce.number().int().positive().optional();

/** Owner Activity filters. `before` = load older entries than this id. */
export const ownerActivityQuerySchema = z.object({
  spaceId: id,
  type: z.enum(OWNER_ACTIVITY_TYPES).optional(),
  from: date,
  to: date,
  before: id,
});

/** Admin Audit log filters. */
export const adminAuditQuerySchema = z.object({
  actorId: id,
  /** Name or phone of the person who did it. */
  who: z.string().trim().max(60).optional(),
  area: z.enum(AUDIT_AREA_KEYS as [string, ...string[]]).optional(),
  action: z.string().trim().regex(/^[a-z_]{2,80}$/).optional(),
  entity: z.string().trim().regex(/^[a-z_]{2,60}$/).optional(),
  entityId: id,
  from: date,
  to: date,
  before: id,
});

export type OwnerActivityQuery = z.infer<typeof ownerActivityQuerySchema>;
export type AdminAuditQuery = z.infer<typeof adminAuditQuerySchema>;
