import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { localityListQuerySchema } from './schema';
import { listActive } from './service';

/** Public: GET /api/localities?city=Mumbai -> active areas for search and forms. Admin endpoints live in the admin module. */
export const localityRoutes = Router();

localityRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ items: await listActive(localityListQuerySchema.parse(req.query).city) });
}));
