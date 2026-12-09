import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { applySchema, declineSchema } from './schema';
import * as gigs from './service';

/** Open gigs board, talent side. Admin endpoints live in the admin module. */
export const gigRoutes = Router();
gigRoutes.use(requireAuth);

const parseId = (v: string) => {
  if (!/^\d{1,15}$/.test(v)) throw new HttpError(404, 'Gig not found', 'gig_not_found');
  return Number(v);
};

gigRoutes.get('/', asyncHandler(async (req, res) => {
  res.json(await gigs.gigsForTalent(req.user!.id));
}));

gigRoutes.get('/count', asyncHandler(async (req, res) => {
  res.json({ count: await gigs.newGigCount(req.user!.id) });
}));

gigRoutes.post('/:id/apply', validateBody(applySchema), asyncHandler(async (req, res) => {
  res.json(await gigs.apply(req.user!.id, parseId(req.params.id), req.body));
}));

/** Decline for a safety reason: no penalty; the safety team follows up. */
gigRoutes.post('/:id/decline', validateBody(declineSchema), asyncHandler(async (req, res) => {
  res.json(await gigs.declineForSafety(req.user!.id, parseId(req.params.id), req.body.reason));
}));

gigRoutes.post('/:id/withdraw', asyncHandler(async (req, res) => {
  res.json(await gigs.withdraw(req.user!.id, parseId(req.params.id)));
}));
