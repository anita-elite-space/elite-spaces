import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { listActive } from './service';

/** Public: GET /api/localities -> active areas for search and forms. Admin endpoints live in the admin module. */
export const localityRoutes = Router();

localityRoutes.get('/', asyncHandler(async (_req, res) => {
  res.json({ items: await listActive() });
}));
