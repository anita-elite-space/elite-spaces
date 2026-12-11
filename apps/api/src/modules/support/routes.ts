import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { parseId } from '../owner/routes';
import { afterQuerySchema, messageSchema, startSchema } from './schema';
import * as support from './service';

/** Customer care chat for any signed-in user. Support team endpoints live in the admin module. */
export const supportRoutes = Router();

supportRoutes.use(requireAuth);

supportRoutes.get('/conversations', asyncHandler(async (req, res) => {
  res.json({ items: await support.listMine(req.user!.id) });
}));

supportRoutes.get('/unread', asyncHandler(async (req, res) => {
  res.json({ unread: await support.unreadForUser(req.user!.id) });
}));

supportRoutes.post('/conversations', validateBody(startSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await support.start(req.user!.id, req.body));
}));

supportRoutes.get('/conversations/:id', asyncHandler(async (req, res) => {
  const { after } = afterQuerySchema.parse(req.query);
  res.json(await support.getMine(req.user!.id, parseId(req.params.id, 'Chat'), after));
}));

supportRoutes.post('/conversations/:id/messages', validateBody(messageSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await support.sendAsUser(req.user!.id, parseId(req.params.id, 'Chat'), req.body.message));
}));

supportRoutes.post('/conversations/:id/close', asyncHandler(async (req, res) => {
  res.json(await support.closeMine(req.user!.id, parseId(req.params.id, 'Chat')));
}));
