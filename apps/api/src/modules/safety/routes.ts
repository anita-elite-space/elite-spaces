import { Router } from 'express';
import { MAX_IMAGE_BYTES, MAX_REPORT_FILES } from '@elite/shared';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { uploadLimiter } from '../../middleware/rateLimit';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import { reportSchema } from './schema';
import * as safety from './service';

/** "Report a problem" for any signed-in user. Safety team endpoints live in the admin module. */
export const reportRoutes = Router();

reportRoutes.post(
  '/',
  requireAuth,
  uploadLimiter,
  receiveFiles([{ name: 'evidence', maxCount: MAX_REPORT_FILES }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const body = reportSchema.parse(req.body);
      res.status(201).json(await safety.createReport(req.user!.id, body, (files?.evidence ?? []).map((f) => f.path)));
    } finally {
      cleanupUploads(files);
    }
  }),
);

reportRoutes.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  res.json({ items: await safety.myReports(req.user!.id) });
}));
