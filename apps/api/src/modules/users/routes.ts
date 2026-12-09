import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { deleteAccountSchema, profileUpdateSchema } from './schema';
import { getMe, requestDeletion, updateMe } from './service';

export const userRoutes = Router();

userRoutes.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json(await getMe(req.user!.id));
}));

userRoutes.patch('/me', requireAuth, validateBody(profileUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await updateMe(req.user!.id, req.body));
}));

/**
 * Asks to delete the account (Apple and DPDP require in-app deletion). The account is hidden and signed out
 * at once; data is removed after the grace period unless the person signs in again.
 */
userRoutes.delete('/me', requireAuth, validateBody(deleteAccountSchema), asyncHandler(async (req, res) => {
  res.json(await requestDeletion(req.user!.id));
}));

// Planned: POST /me/device-token (push notifications)
