import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { matchBriefSchema, moreOptionsSchema, pickSchema } from './schema';
import * as matches from './service';

/** Get Matched, customer side. Admin endpoints live in the admin module. */
export const matchRoutes = Router();
matchRoutes.use(requireAuth);

const parseId = (v: string) => {
  if (!/^\d{1,15}$/.test(v)) throw new HttpError(404, 'Request not found', 'match_not_found');
  return Number(v);
};

matchRoutes.post('/', validateBody(matchBriefSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await matches.createRequest(req.user!.id, req.body));
}));

matchRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ items: await matches.listOwn(req.user!.id) });
}));

matchRoutes.get('/:id', asyncHandler(async (req, res) => {
  res.json(await matches.getOwn(req.user!.id, parseId(req.params.id)));
}));

matchRoutes.post('/:id/pick', validateBody(pickSchema), asyncHandler(async (req, res) => {
  res.json(await matches.pick(req.user!.id, parseId(req.params.id), req.body.talentId));
}));

matchRoutes.post('/:id/more', validateBody(moreOptionsSchema), asyncHandler(async (req, res) => {
  res.json(await matches.askForMore(req.user!.id, parseId(req.params.id), req.body.comment));
}));

matchRoutes.post('/:id/cancel', asyncHandler(async (req, res) => {
  res.json(await matches.cancel(req.user!.id, parseId(req.params.id)));
}));
