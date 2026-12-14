import { Router } from 'express';
import { MAX_CHECKIN_PHOTOS, MAX_DAMAGE_PHOTOS, MAX_IMAGE_BYTES } from '@elite/shared';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { loadPermissions } from '../../middleware/permissions';
import { uploadLimiter } from '../../middleware/rateLimit';
import { sendStoredFile } from '../../utils/sendStoredFile';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import { reportSchema, respondSchema } from './schema';
import * as damage from './service';

function idOf(raw: string | undefined, what = 'Damage claim'): number {
  const n = Number(raw);
  if (!/^\d{1,15}$/.test(String(raw)) || !Number.isSafeInteger(n) || n <= 0) throw new HttpError(404, `${what} not found`, 'not_found');
  return n;
}

/** /api/damage: the customer's side (only claims our team forwarded) and file viewing for everyone allowed. */
export const damageRoutes = Router();
damageRoutes.use(requireAuth);

damageRoutes.get('/:id', asyncHandler(async (req, res) => {
  res.json(await damage.customerGet(req.user!.id, idOf(req.params.id)));
}));

damageRoutes.post(
  '/:id/respond',
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_DAMAGE_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      res.json(await damage.respond(req.user!.id, idOf(req.params.id), respondSchema.parse(req.body), (files?.photos ?? []).map((f) => f.path)));
    } finally {
      cleanupUploads(files);
    }
  }),
);

/** Development only (fake Razorpay): pay the damage payment link through the normal signed webhook. */
damageRoutes.post('/:id/simulate-pay', asyncHandler(async (req, res) => {
  await damage.simulatePay(req.user!.id, idOf(req.params.id));
  res.json(await damage.customerGet(req.user!.id, idOf(req.params.id)));
}));

damageRoutes.get('/:id/files/:fileId', asyncHandler(async (req, res) => {
  const isPaymentsAdmin = req.user!.role === 'admin' && (await loadPermissions(req.user!.id)).includes('payments.manage');
  const file = await damage.claimFile({ id: req.user!.id, role: req.user!.role, isPaymentsAdmin }, idOf(req.params.id), idOf(req.params.fileId, 'File'));
  await sendStoredFile(req, res, file, 'private, no-store');
}));

/** Owner: POST /api/owner/bookings/:id/damage (multipart: description, amountRupees, photos 1-5, bill optional). */
export const ownerReportHandlers = [
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_DAMAGE_PHOTOS }, { name: 'bill', maxCount: 1 }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const body = reportSchema.parse(req.body);
      const id = await damage.report(req.user!.id, String(req.params.id), { description: body.description, amountPaise: body.amountRupees * 100 },
        (files?.photos ?? []).map((f) => f.path), files?.bill?.[0]?.path);
      res.status(201).json({ id });
    } finally {
      cleanupUploads(files);
    }
  }),
];

/** Customer: POST /api/bookings/:id/checkin (multipart photos, optional, first 30 minutes). */
export const checkinHandlers = [
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_CHECKIN_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      res.status(201).json({ added: await damage.addCheckinPhotos(req.user!.id, String(req.params.id), (files?.photos ?? []).map((f) => f.path)) });
    } finally {
      cleanupUploads(files);
    }
  }),
];
