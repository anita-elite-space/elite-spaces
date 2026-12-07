import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import {
  blockSchema,
  equipmentSchema,
  hoursSchema,
  idParam,
  onboardSchema,
  ownerBookingsQuerySchema,
  photosSchema,
  rulesSchema,
  spaceCreateSchema,
  spaceUpdateSchema,
} from './schema';
import * as owner from './service';

export const ownerRoutes = Router();
ownerRoutes.use(requireAuth);

export const parseId = (value: string, what = 'Space') => {
  const parsed = idParam.safeParse(value);
  if (!parsed.success) throw new HttpError(404, `${what} not found`, `${what.toLowerCase()}_not_found`);
  return parsed.data;
};

// Any signed-in user can become an owner; listings still need admin approval.
ownerRoutes.post(
  '/onboard',
  validateBody(onboardSchema),
  asyncHandler(async (req, res) => {
    res.json(await owner.onboard(req.user!.id, req.body.name));
  }),
);

// Everything below is for owners only, limited to their own spaces.
ownerRoutes.use(requireRole('owner'));

const scope = (req: { user?: { id: number } }) => owner.ownerScope(req.user!.id);

/** Runs a change on one of my spaces, then responds with the updated space. */
const mutate = (fn: (s: owner.SpaceScope, spaceId: number, body: any) => Promise<unknown>) =>
  asyncHandler(async (req, res) => {
    const spaceId = parseId(req.params.spaceId);
    await fn(scope(req), spaceId, req.body);
    res.json(await owner.getSpace(scope(req), spaceId));
  });

ownerRoutes.get('/spaces', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listSpaces(req.user!.id) });
}));

ownerRoutes.post('/spaces', validateBody(spaceCreateSchema), asyncHandler(async (req, res) => {
  const id = await owner.createSpace(req.user!.id, req.body);
  res.status(201).json(await owner.getSpace(scope(req), id));
}));

ownerRoutes.get('/spaces/:spaceId', asyncHandler(async (req, res) => {
  res.json(await owner.getSpace(scope(req), parseId(req.params.spaceId)));
}));

ownerRoutes.patch('/spaces/:spaceId', validateBody(spaceUpdateSchema), mutate(owner.updateSpace));
ownerRoutes.put('/spaces/:spaceId/hours', validateBody(hoursSchema), mutate(owner.replaceHours));
ownerRoutes.put('/spaces/:spaceId/photos', validateBody(photosSchema), mutate(owner.replacePhotos));
ownerRoutes.put('/spaces/:spaceId/equipment', validateBody(equipmentSchema), mutate(owner.replaceEquipment));
ownerRoutes.put('/spaces/:spaceId/rules', validateBody(rulesSchema), mutate(owner.replaceRules));
ownerRoutes.post('/spaces/:spaceId/submit', mutate((s, id) => owner.submitForReview(s, id)));

ownerRoutes.get('/spaces/:spaceId/blocks', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listBlocks(scope(req), parseId(req.params.spaceId)) });
}));

ownerRoutes.post('/spaces/:spaceId/blocks', validateBody(blockSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await owner.createBlock(scope(req), parseId(req.params.spaceId), req.body));
}));

ownerRoutes.delete('/spaces/:spaceId/blocks/:blockId', asyncHandler(async (req, res) => {
  await owner.deleteBlock(scope(req), parseId(req.params.spaceId), parseId(req.params.blockId, 'Block'));
  res.status(204).end();
}));

// GET /api/owner/bookings?from=ISO&to=ISO&spaceId=
ownerRoutes.get('/bookings', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listBookings(req.user!.id, ownerBookingsQuerySchema.parse(req.query)) });
}));
