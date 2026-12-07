import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { getMe } from './service';

export const userRoutes = Router();

userRoutes.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getMe(req.user!.id));
  }),
);

// Planned endpoints:
// PATCH /me
// DELETE /me  - account deletion (required by Apple)
// POST /me/device-token
