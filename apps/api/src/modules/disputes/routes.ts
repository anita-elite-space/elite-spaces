import { Router } from 'express';
import { MAX_DISPUTE_PHOTOS, MAX_IMAGE_BYTES } from '@elite/shared';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { loadPermissions } from '../../middleware/permissions';
import { uploadLimiter } from '../../middleware/rateLimit';
import { sendStoredFile } from '../../utils/sendStoredFile';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import { HttpError } from '../../middleware/error';
import { ownerReplySchema, reportSchema } from './schema';
import * as disputes from './service';

/** Reading a report and its photos (customer, owner of the space, or admins with disputes.manage). */
export const disputeRoutes = Router();

// Own copy (importing the owner router's helper would create an import cycle).
function parseId(raw: string | undefined, what: string): number {
  const n = Number(raw);
  if (!/^\d{1,15}$/.test(String(raw)) || !Number.isSafeInteger(n) || n <= 0) throw new HttpError(404, `${what} not found`, 'not_found');
  return n;
}
disputeRoutes.use(requireAuth);

const isPaymentsAdmin = async (user: { id: number; role: string }) =>
  user.role === 'admin' && (await loadPermissions(user.id)).includes('disputes.manage');

disputeRoutes.get('/:id', asyncHandler(async (req, res) => {
  res.json(await disputes.getDispute(req.user!, parseId(req.params.id, 'Report'), await isPaymentsAdmin(req.user!)));
}));

disputeRoutes.get('/:id/files/:fileId', asyncHandler(async (req, res) => {
  const file = await disputes.disputeFile(req.user!, await isPaymentsAdmin(req.user!), parseId(req.params.id, 'Report'), parseId(req.params.fileId, 'Photo'));
  await sendStoredFile(req, res, file, 'private, no-store');
}));

/** Customer: POST /api/bookings/:id/dispute (multipart: issue, note, photos). Mounted from the bookings router. */
export const reportHandlers = [
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_DISPUTE_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const body = reportSchema.parse(req.body);
      const id = await disputes.report(req.user!.id, String(req.params.id), body, (files?.photos ?? []).map((f) => f.path));
      res.status(201).json({ id });
    } finally {
      cleanupUploads(files);
    }
  }),
];

/** Owner: POST /api/owner/disputes/:id/reply (multipart: reply, photos). Mounted from the owner router. */
export const ownerReplyHandlers = [
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_DISPUTE_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const { reply } = ownerReplySchema.parse(req.body);
      const id = parseId(req.params.id, 'Report');
      await disputes.ownerReply(req.user!.id, id, reply, (files?.photos ?? []).map((f) => f.path));
      res.json(await disputes.getDispute(req.user!, id, false));
    } finally {
      cleanupUploads(files);
    }
  }),
];
