import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { enquirySchema, myTalentCreateSchema, myTalentSubmitSchema, myTalentUpdateSchema, talentSearchSchema } from './schema';
import * as onboarding from './onboarding';
import * as verification from './verification';
import { kycFieldsSchema, socialSchema } from './verificationSchema';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '@elite/shared';
import { uploadLimiter } from '../../middleware/rateLimit';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import * as talent from './service';

/** Public talent search. "I'm interested" needs a signed-in user. Admin endpoints live in the admin module. */
export const talentRoutes = Router();

const slugParam = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(190);
const parseSlug = (value: string) => {
  const parsed = slugParam.safeParse(value);
  if (!parsed.success) throw new HttpError(404, 'Profile not found', 'talent_not_found');
  return parsed.data;
};

// ---------------------------------------------------------------- the signed-in talent's own profile
// Declared before '/:slug' so "me" is never treated as a profile slug.

talentRoutes.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ profile: await onboarding.getMine(req.user!.id) });
}));

talentRoutes.post('/me', requireAuth, validateBody(myTalentCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await onboarding.createMine(req.user!.id, req.body));
}));

talentRoutes.patch('/me', requireAuth, validateBody(myTalentUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await onboarding.updateMine(req.user!.id, req.body));
}));

talentRoutes.post('/me/submit', requireAuth, validateBody(myTalentSubmitSchema), asyncHandler(async (req, res) => {
  res.json(await onboarding.submitMine(req.user!.id));
}));

// ---------------------------------------------------------------- verification (Phase 3b): private uploads
// Sign-in is checked before any file is received.

talentRoutes.post(
  '/me/kyc',
  requireAuth,
  uploadLimiter,
  receiveFiles([{ name: 'idFront' }, { name: 'idBack' }, { name: 'selfie' }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const fields = kycFieldsSchema.parse(req.body);
      res.json(
        await verification.submitKyc(req.user!.id, fields, {
          idFront: files?.idFront?.[0]?.path,
          idBack: files?.idBack?.[0]?.path,
          selfie: files?.selfie?.[0]?.path,
        }),
      );
    } finally {
      cleanupUploads(files);
    }
  }),
);

talentRoutes.post(
  '/me/audition',
  requireAuth,
  uploadLimiter,
  receiveFiles([{ name: 'video' }], MAX_VIDEO_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      res.json(await verification.submitAudition(req.user!.id, files?.video?.[0]?.path));
    } finally {
      cleanupUploads(files);
    }
  }),
);

talentRoutes.post('/me/social/code', requireAuth, asyncHandler(async (req, res) => {
  res.json(await verification.socialCode(req.user!.id));
}));

talentRoutes.post('/me/social', requireAuth, validateBody(socialSchema), asyncHandler(async (req, res) => {
  res.json(await verification.submitSocial(req.user!.id, req.body));
}));

// ---------------------------------------------------------------- public

talentRoutes.get('/', asyncHandler(async (req, res) => {
  res.json(await talent.search(talentSearchSchema.parse(req.query)));
}));

talentRoutes.get('/:slug', asyncHandler(async (req, res) => {
  res.json(await talent.getPublished(parseSlug(req.params.slug)));
}));

talentRoutes.post('/:slug/interest', requireAuth, validateBody(enquirySchema), asyncHandler(async (req, res) => {
  res.status(201).json(await talent.createEnquiry(req.user!.id, parseSlug(req.params.slug), req.body));
}));
