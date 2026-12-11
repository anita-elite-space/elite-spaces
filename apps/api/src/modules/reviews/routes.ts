import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { reviewSchema } from './schema';
import * as reviews from './service';

/** Customers review completed bookings. Public reviews: GET /api/spaces/:idOrSlug/reviews. Admin: admin module. */
export const reviewRoutes = Router();

reviewRoutes.post('/', requireAuth, validateBody(reviewSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await reviews.createReview(req.user!.id, req.body));
}));
