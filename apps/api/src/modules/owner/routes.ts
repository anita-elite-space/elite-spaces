import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import {
  blockSchema,
  declineSchema,
  equipmentSchema,
  ownerRatesSchema,
  reviewNoteSchema,
  closeSchema,
  submitSchema,
  hoursSchema,
  idParam,
  onboardSchema,
  ownerBookingTabSchema,
  ownerBookingsQuerySchema,
  photoOrderSchema,
  rulesSchema,
  ownerSpaceCreateSchema,
  ownerSpaceUpdateSchema,
} from './schema';
import * as owner from './service';
import * as photos from './photos';
import * as reviews from '../reviews/service';
import * as payouts from '../payouts/service';
import { MAX_IMAGE_BYTES, MAX_SPACE_PHOTOS, MAX_VIDEO_BYTES, PROPERTY_DOC_KINDS } from '@elite/shared';
import { uploadLimiter } from '../../middleware/rateLimit';
import { sendStoredFile } from '../../utils/sendStoredFile';
import * as reschedule from '../bookings/reschedule';
import { rescheduleDeclineSchema } from '../bookings/schema';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import * as audit from '../audit/service';
import { ownerActivityQuerySchema } from '../audit/schema';
import * as closing from './closing';
import { ownerReplyHandlers } from '../disputes/routes';
import * as propertyVerification from '../propertyVerification/service';
import { docFieldsSchema, submitSchema as pvSubmitSchema } from '../propertyVerification/schema';
import { ownerReportHandlers } from '../damageClaims/routes';
import * as damageClaims from '../damageClaims/service';

export const ownerRoutes = Router();
ownerRoutes.use(requireAuth);

export const parseId = (value: string, what = 'Space') => {
  const parsed = idParam.safeParse(value);
  if (!parsed.success) throw new HttpError(404, `${what} not found`, `${what.toLowerCase()}_not_found`);
  return parsed.data;
};

// Any signed-in user can become an owner; listings still need admin approval.
ownerRoutes.post(
  '/onboard',
  validateBody(onboardSchema),
  asyncHandler(async (req, res) => {
    res.json(await owner.onboard(req.user!.id, req.body.name));
  }),
);

// Everything below is for owners only, limited to their own spaces.
ownerRoutes.use(requireRole('owner'));

const scope = (req: { user?: { id: number } }) => owner.ownerScope(req.user!.id);

/** Runs a change on one of my spaces, then responds with the updated space. */
const mutate = (fn: (s: owner.SpaceScope, spaceId: number, body: any) => Promise<unknown>) =>
  asyncHandler(async (req, res) => {
    const spaceId = parseId(req.params.spaceId);
    await fn(scope(req), spaceId, req.body);
    res.json(await owner.getSpace(scope(req), spaceId));
  });

ownerRoutes.get('/spaces', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listSpaces(req.user!.id) });
}));

ownerRoutes.post('/spaces', validateBody(ownerSpaceCreateSchema), asyncHandler(async (req, res) => {
  const id = await owner.createSpace(req.user!.id, req.body);
  res.status(201).json(await owner.getSpace(scope(req), id));
}));

ownerRoutes.get('/spaces/:spaceId', asyncHandler(async (req, res) => {
  res.json(await owner.getSpace(scope(req), parseId(req.params.spaceId)));
}));

ownerRoutes.patch('/spaces/:spaceId', validateBody(ownerSpaceUpdateSchema), mutate(owner.updateSpace));
ownerRoutes.put('/spaces/:spaceId/hours', validateBody(hoursSchema), mutate(owner.replaceHours));
// Photos: upload (multipart field "photos"), delete one, set the order (first = cover).
ownerRoutes.post(
  '/spaces/:spaceId/photos',
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_SPACE_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const spaceId = parseId(req.params.spaceId);
      await photos.addSpacePhotos(scope(req), spaceId, (files?.photos ?? []).map((f) => f.path));
      res.status(201).json(await owner.getSpace(scope(req), spaceId));
    } finally {
      cleanupUploads(files);
    }
  }),
);
ownerRoutes.delete('/spaces/:spaceId/photos/:photoId', asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await photos.deleteSpacePhoto(scope(req), spaceId, parseId(req.params.photoId, 'Photo'));
  res.json(await owner.getSpace(scope(req), spaceId));
}));
ownerRoutes.put('/spaces/:spaceId/photos/order', validateBody(photoOrderSchema), mutate((s, id, body) => photos.reorderSpacePhotos(s, id, body.ids)));
ownerRoutes.put('/spaces/:spaceId/equipment', validateBody(equipmentSchema), mutate(owner.replaceEquipment));
ownerRoutes.put('/spaces/:spaceId/rules', validateBody(rulesSchema), mutate(owner.replaceRules));
ownerRoutes.put('/spaces/:spaceId/rates', validateBody(ownerRatesSchema), mutate(owner.replaceOwnerRates));
ownerRoutes.post('/spaces/:spaceId/submit', validateBody(submitSchema), mutate((s, id, body) => owner.submitForReview(s, id, body.note, body.acceptTerms === true, body.declaration === true)));
// Owner & property verification: documents (multipart) and sending them to our team.
// Either one field per kind, or a single "file" plus a "kind" chosen from the website's dropdown.
const PROPERTY_UPLOAD_FIELDS = [...PROPERTY_DOC_KINDS.map((name) => ({ name, maxCount: 1 })), { name: 'file', maxCount: 1 }];
ownerRoutes.post(
  '/spaces/:spaceId/verification',
  uploadLimiter,
  receiveFiles(PROPERTY_UPLOAD_FIELDS, MAX_VIDEO_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const spaceId = parseId(req.params.spaceId);
      const paths: Record<string, string> = Object.fromEntries(PROPERTY_DOC_KINDS.filter((k) => files?.[k]?.[0]).map((k) => [k, files![k]![0].path]));
      const fields = docFieldsSchema.parse(req.body);
      if (files?.file?.[0]) {
        if (!fields.kind) throw new HttpError(400, 'Choose which document this is.', 'kind_required');
        paths[fields.kind] = files.file[0].path;
      }
      await propertyVerification.uploadDocs(scope(req), spaceId, fields, paths);
      res.json(await owner.getSpace(scope(req), spaceId));
    } finally {
      cleanupUploads(files);
    }
  }),
);
ownerRoutes.get('/spaces/:spaceId/verification/files/:fileId', asyncHandler(async (req, res) => {
  const file = await propertyVerification.openOwnerFile(scope(req), parseId(req.params.spaceId), parseId(req.params.fileId, 'File'));
  await sendStoredFile(req, res, file, 'private, no-store');
}));
ownerRoutes.post('/spaces/:spaceId/verification/submit', validateBody(pvSubmitSchema), mutate((s, id) => propertyVerification.submit(s, id)));

ownerRoutes.post('/spaces/:spaceId/close', validateBody(closeSchema), mutate((s, id, body) => closing.requestClose(s, id, body)));
ownerRoutes.get('/spaces/:spaceId/statement', asyncHandler(async (req, res) => {
  res.json(await closing.closingStatement(scope(req), parseId(req.params.spaceId)));
}));
ownerRoutes.post('/spaces/:spaceId/close/cancel', mutate((s, id) => closing.cancelClose(s, id)));
ownerRoutes.delete('/spaces/:spaceId', asyncHandler(async (req, res) => {
  await closing.deleteDraft(scope(req), parseId(req.params.spaceId));
  res.status(204).end();
}));
ownerRoutes.post('/spaces/:spaceId/notes', validateBody(reviewNoteSchema), mutate((s, id, body) => owner.addOwnerNote(s, id, body.note)));

ownerRoutes.get('/spaces/:spaceId/blocks', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listBlocks(scope(req), parseId(req.params.spaceId)) });
}));

ownerRoutes.post('/spaces/:spaceId/blocks', validateBody(blockSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await owner.createBlock(scope(req), parseId(req.params.spaceId), req.body));
}));

ownerRoutes.delete('/spaces/:spaceId/blocks/:blockId', asyncHandler(async (req, res) => {
  await owner.deleteBlock(scope(req), parseId(req.params.spaceId), parseId(req.params.blockId, 'Block'));
  res.status(204).end();
}));

// GET /api/owner/bookings?from=ISO&to=ISO&spaceId=
ownerRoutes.get('/bookings', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listBookings(req.user!.id, ownerBookingsQuerySchema.parse(req.query)) });
}));

ownerRoutes.get('/summary', asyncHandler(async (req, res) => {
  res.json(await owner.summary(req.user!.id));
}));

// GET /api/owner/booking-list?tab=requests|upcoming|past|cancelled
ownerRoutes.get('/booking-list', asyncHandler(async (req, res) => {
  res.json({ items: await owner.listBookingsTab(req.user!.id, ownerBookingTabSchema.parse(req.query).tab) });
}));

/** Booking ids in URLs are the public UUID. */
const bookingId = (value: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return value;
};

ownerRoutes.post('/bookings/:id/approve', asyncHandler(async (req, res) => {
  res.json(await owner.approveBooking(req.user!.id, bookingId(req.params.id)));
}));

ownerRoutes.post('/bookings/:id/decline', validateBody(declineSchema), asyncHandler(async (req, res) => {
  res.json(await owner.declineBooking(req.user!.id, bookingId(req.params.id), req.body.reason));
}));

// Reschedule requests (spaces where the owner approves bookings).
ownerRoutes.post('/reschedules/:requestId/approve', asyncHandler(async (req, res) => {
  await reschedule.approveReschedule(req.user!.id, parseId(req.params.requestId, 'Request'));
  res.status(204).end();
}));
ownerRoutes.post('/reschedules/:requestId/decline', validateBody(rescheduleDeclineSchema), asyncHandler(async (req, res) => {
  await reschedule.declineReschedule(req.user!.id, parseId(req.params.requestId, 'Request'), req.body.reason || undefined);
  res.status(204).end();
}));

/** Activity history: my spaces, bookings and payouts (no staff names, prices or amounts). */
ownerRoutes.get('/activity', asyncHandler(async (req, res) => {
  res.json(await audit.ownerActivity(req.user!.id, ownerActivityQuerySchema.parse(req.query)));
}));

/** Reply once to a customer's "space not ready" report (multipart: reply, up to 3 photos). */
ownerRoutes.post('/disputes/:id/reply', ...ownerReplyHandlers);

/** Damage: report to Elite Spaces (never directly to the customer) and see our team's updates. */
ownerRoutes.post('/bookings/:id/damage', ...ownerReportHandlers);
ownerRoutes.get('/damage', asyncHandler(async (req, res) => {
  res.json({ items: await damageClaims.ownerList(req.user!.id) });
}));
ownerRoutes.get('/damage/:id', asyncHandler(async (req, res) => {
  res.json(await damageClaims.ownerGet(req.user!.id, parseId(req.params.id, 'Damage claim')));
}));

ownerRoutes.get('/reviews', asyncHandler(async (req, res) => {
  res.json({ items: await reviews.ownerReviews(req.user!.id) });
}));

// Earnings: weekly net payouts and booking counts only (never the customer price).
ownerRoutes.get('/payouts', asyncHandler(async (req, res) => {
  res.json({ items: await payouts.ownerPayouts(req.user!.id) });
}));
