import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { HttpError } from '../../middleware/error';
import { availabilityQuerySchema, searchQuerySchema, spaceRefSchema } from './schema';
import { getAvailability, getSpace, searchSpaces } from './service';

export const spaceRoutes = Router();

const parseRef = (value: string) => {
  const ref = spaceRefSchema.safeParse(value);
  if (!ref.success) throw new HttpError(404, 'Space not found', 'space_not_found');
  return ref.data;
};

// GET /api/spaces?locality=&type=&minPricePaise=&maxPricePaise=&date=&startTime=&endTime=&page=&pageSize=
spaceRoutes.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await searchSpaces(searchQuerySchema.parse(req.query)));
  }),
);

// GET /api/spaces/:idOrSlug/availability?date=YYYY-MM-DD   (date is local Asia/Kolkata)
spaceRoutes.get(
  '/:idOrSlug/availability',
  asyncHandler(async (req, res) => {
    const { date } = availabilityQuerySchema.parse(req.query);
    res.json(await getAvailability(parseRef(req.params.idOrSlug), date));
  }),
);

// GET /api/spaces/:idOrSlug
spaceRoutes.get(
  '/:idOrSlug',
  asyncHandler(async (req, res) => {
    res.json(await getSpace(parseRef(req.params.idOrSlug)));
  }),
);
