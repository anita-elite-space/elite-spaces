import { Router } from 'express';
import { z } from 'zod';
import { TALENT_CATEGORIES } from '@elite/shared';
import { asyncHandler } from '../../middleware/asyncHandler';
import { optionalAuth, requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import * as showcase from './service';

/** Showcase feed: public to watch; likes and saves need sign-in. */
export const showcaseRoutes = Router();

const feedQuery = z.object({
  category: z.enum(TALENT_CATEGORIES).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

const parseMediaId = (v: string) => {
  if (!/^\d{1,15}$/.test(v)) throw new HttpError(404, 'Video not found', 'video_not_found');
  return Number(v);
};

showcaseRoutes.get('/', optionalAuth, asyncHandler(async (req, res) => {
  res.json(await showcase.feed(req.user?.id ?? null, feedQuery.parse(req.query)));
}));

showcaseRoutes.get('/saved', requireAuth, asyncHandler(async (req, res) => {
  res.json({ items: await showcase.saved(req.user!.id) });
}));

for (const [path, fn] of [['like', showcase.setLike], ['save', showcase.setSave]] as const) {
  showcaseRoutes.post(`/:mediaId/${path}`, requireAuth, asyncHandler(async (req, res) => {
    res.json(await fn(req.user!.id, parseMediaId(req.params.mediaId), true));
  }));
  showcaseRoutes.delete(`/:mediaId/${path}`, requireAuth, asyncHandler(async (req, res) => {
    res.json(await fn(req.user!.id, parseMediaId(req.params.mediaId), false));
  }));
}
