import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { HttpError } from '../../middleware/error';
import { availabilityQuerySchema, searchQuerySchema, spaceRefSchema } from './schema';
import { getAvailability, getSpace, searchSpaces } from './service';
import { optionalAuth } from '../../middleware/auth';
import { sendStoredFile } from '../../utils/sendStoredFile';
import { photoFile } from '../owner/photos';
import { spaceReviews } from '../reviews/service';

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

// GET /api/spaces/photos/:photoId[?size=thumb]  -> an uploaded studio photo, or its 480 px card copy
// (live studios: anyone; others: owner and admins). A photo id never changes its picture, so live photos cache long.
spaceRoutes.get(
  '/photos/:photoId',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const photoId = Number(req.params.photoId);
    if (!/^\d{1,15}$/.test(req.params.photoId) || !Number.isSafeInteger(photoId)) throw new HttpError(404, 'Photo not found', 'photo_not_found');
    const file = await photoFile(photoId, req.user, req.query.size === 'thumb' ? 'thumb' : 'full');
    await sendStoredFile(req, res, file, file.isPublic ? 'public, max-age=2592000' : 'private, no-store');
  }),
);

// GET /api/spaces/:idOrSlug/reviews -> visible reviews of a live studio (first names only)
spaceRoutes.get(
  '/:idOrSlug/reviews',
  asyncHandler(async (req, res) => {
    res.json({ items: await spaceReviews(parseRef(req.params.idOrSlug)) });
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
