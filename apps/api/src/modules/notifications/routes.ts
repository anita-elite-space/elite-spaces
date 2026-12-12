import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import * as notifications from './service';

/** The signed-in user's own notifications (the 🔔 bell). Nobody can read another person's notifications. */
export const notificationRoutes = Router();

notificationRoutes.use(requireAuth);

notificationRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ items: await notifications.listMine(req.user!.id) });
}));

notificationRoutes.get('/unread', asyncHandler(async (req, res) => {
  res.json({ unread: await notifications.unreadCount(req.user!.id) });
}));

notificationRoutes.post('/read', asyncHandler(async (req, res) => {
  await notifications.markAllRead(req.user!.id);
  res.json({ ok: true });
}));
