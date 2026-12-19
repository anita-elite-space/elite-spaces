import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { localityListQuerySchema } from './schema';
import { listActive, lookupPincode } from './service';
import { HttpError } from '../../middleware/error';

/** Public: GET /api/localities?city=Mumbai -> active areas for search and forms. Admin endpoints live in the admin module. */
export const localityRoutes = Router();

localityRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ items: await listActive(localityListQuerySchema.parse(req.query).city) });
}));

/** Public: GET /api/localities/pincode/411045 -> city and the areas we list in that pincode. */
localityRoutes.get('/pincode/:pincode', asyncHandler(async (req, res) => {
  if (!/^\d{6}$/.test(req.params.pincode)) throw new HttpError(400, 'Enter a 6-digit pincode.', 'bad_pincode');
  res.json(await lookupPincode(req.params.pincode));
}));
