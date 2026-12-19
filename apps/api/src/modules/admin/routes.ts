import { Router } from 'express';
import { HttpError } from '../../middleware/error';
import { pool } from '../../config/db';
import { audit } from '../../utils/audit';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { loadPermissions, requirePermission } from '../../middleware/permissions';
import { validateBody } from '../../middleware/validate';
import { localityCreateSchema, localityUpdateSchema } from '../localities/schema';
import * as localities from '../localities/service';
import {
  equipmentSchema,
  reviewNoteSchema,
  hoursSchema,
  photoOrderSchema,
  rulesSchema,
  spaceUpdateSchema,
} from '../owner/schema';
import { parseId } from '../owner/routes';
import * as owner from '../owner/service';
import {
  sendBackSchema,
  customerPricesSchema,
  adminCreateSchema,
  adminSpaceCreateSchema,
  adminSpacesQuerySchema,
  ownerCreateSchema,
  ownerSearchSchema,
  permissionsSchema,
  accessSchema,
  roleCreateSchema,
  roleUpdateSchema,
  reasonSchema,
} from './schema';
import * as admin from './service';
import * as roles from './roles';
import { faqStats } from '../faq/routes';
import {
  TALENT_ACTIONS,
  adminTalentQuerySchema,
  badgeSchema,
  talentActionSchema,
  enquiryQuerySchema,
  enquiryUpdateSchema,
  talentCreateSchema,
  talentUpdateSchema,
  talentVideosSchema,
} from '../talent/schema';
import * as talent from '../talent/service';
import * as verification from '../talent/verification';
import * as portfolio from '../talent/portfolio';
import * as matches from '../matches/service';
import * as gigs from '../gigs/service';
import * as showcase from '../showcase/service';
import * as safety from '../safety/service';
import * as safetyBasics from '../talent/safetyBasics';
import * as spacePhotos from '../owner/photos';
import * as payments from '../payments/service';
import * as reviews from '../reviews/service';
import * as payouts from '../payouts/service';
import { calculateSchema, markPaidSchema, weekQuerySchema } from '../payouts/schema';
import { adminReviewsQuerySchema, hideReviewSchema } from '../reviews/schema';
import { adminBookingsQuerySchema, adminCancelSchema } from '../payments/schema';
import * as support from '../support/service';
import { adminStartSchema, adminSupportQuerySchema, afterQuerySchema, messageSchema } from '../support/schema';
import { emergencyContactsSchema, policeRemoveSchema, policeSchema } from '../talent/schema';
import { incidentQuerySchema, noteSchema, resolveSchema } from '../safety/schema';
import { z } from 'zod';
import { adminGigQuerySchema, gigCreateSchema, gigUpdateSchema, selectSchema } from '../gigs/schema';
import { adminMatchQuerySchema, closeSchema, shortlistSchema } from '../matches/schema';
import { MAX_IMAGE_BYTES, MAX_PORTFOLIO_PHOTOS, MAX_SPACE_PHOTOS, MAX_VIDEO_BYTES } from '@elite/shared';
import { cleanupUploads, receiveFiles, type UploadedFiles } from '../../utils/uploads';
import { sendStoredFile } from '../../utils/sendStoredFile';
import { uploadLimiter } from '../../middleware/rateLimit';
import { decisionSchema, kycDecisionSchema } from '../talent/verificationSchema';
import * as auditLog from '../audit/service';
import { adminAuditQuerySchema } from '../audit/schema';
import * as closing from '../owner/closing';
import * as disputes from '../disputes/service';
import { decideSchema, disputeListSchema } from '../disputes/schema';
import * as propertyVerification from '../propertyVerification/service';
import { decideSchema as pvDecideSchema, listSchema as pvListSchema, reviewSchema as pvReviewSchema } from '../propertyVerification/schema';
import * as damageClaims from '../damageClaims/service';
import { decideSchema as damageDecideSchema, forwardSchema as damageForwardSchema, listSchema as damageListSchema, rejectSchema as damageRejectSchema } from '../damageClaims/schema';

export const adminRoutes = Router();
// Admin role first; then each route checks a specific permission, read fresh from the database.
adminRoutes.use(requireAuth, requireRole('admin'));

const can = requirePermission;
const me = (req: { user?: { id: number } }) => req.user!.id;

// ---------------------------------------------------------------- me and dashboard

adminRoutes.get('/me', asyncHandler(async (req, res) => {
  res.json({ id: me(req), permissions: await loadPermissions(me(req)) });
}));

adminRoutes.get('/dashboard', asyncHandler(async (_req, res) => {
  res.json(await admin.dashboard());
}));

// ---------------------------------------------------------------- studios

adminRoutes.get('/spaces', can('studios.manage', 'studios.review'), asyncHandler(async (req, res) => {
  res.json(await admin.listSpaces(adminSpacesQuerySchema.parse(req.query)));
}));

// The BG team (properties.verify) may read a space to check every detail; it cannot change anything.
adminRoutes.get('/spaces/:spaceId', can('studios.manage', 'studios.review', 'properties.verify'), asyncHandler(async (req, res) => {
  res.json(await admin.getSpace(parseId(req.params.spaceId)));
}));

adminRoutes.post('/spaces', can('studios.manage'), validateBody(adminSpaceCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await admin.createSpaceForOwner(me(req), req.body));
}));

/** Runs an edit on any studio (admin scope), then responds with the updated studio. */
const edit = (fn: (s: owner.SpaceScope, spaceId: number, body: any) => Promise<unknown>) =>
  asyncHandler(async (req, res) => {
    const spaceId = parseId(req.params.spaceId);
    await fn(admin.adminScope(me(req)), spaceId, req.body);
    res.json(await admin.getSpace(spaceId));
  });

adminRoutes.patch('/spaces/:spaceId', can('studios.manage'), validateBody(spaceUpdateSchema), edit(owner.updateSpace));
adminRoutes.put('/spaces/:spaceId/hours', can('studios.manage'), validateBody(hoursSchema), edit(owner.replaceHours));
adminRoutes.post(
  '/spaces/:spaceId/photos',
  can('studios.manage'),
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: MAX_SPACE_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const spaceId = parseId(req.params.spaceId);
      await spacePhotos.addSpacePhotos(admin.adminScope(me(req)), spaceId, (files?.photos ?? []).map((f) => f.path));
      res.status(201).json(await admin.getSpace(spaceId));
    } finally {
      cleanupUploads(files);
    }
  }),
);
adminRoutes.delete('/spaces/:spaceId/photos/:photoId', can('studios.manage'), asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await spacePhotos.deleteSpacePhoto(admin.adminScope(me(req)), spaceId, parseId(req.params.photoId, 'Photo'));
  res.json(await admin.getSpace(spaceId));
}));
adminRoutes.put('/spaces/:spaceId/photos/order', can('studios.manage'), validateBody(photoOrderSchema), edit((s, id, body) => spacePhotos.reorderSpacePhotos(s, id, body.ids)));
adminRoutes.put('/spaces/:spaceId/equipment', can('studios.manage'), validateBody(equipmentSchema), edit(owner.replaceEquipment));
adminRoutes.put('/spaces/:spaceId/rules', can('studios.manage'), validateBody(rulesSchema), edit(owner.replaceRules));
adminRoutes.put('/spaces/:spaceId/prices', can('studios.manage'), validateBody(customerPricesSchema), edit(admin.replaceCustomerPrices));

const status = (action: admin.SpaceAction, withReason = false) =>
  asyncHandler(async (req, res) => {
    res.json(await admin.changeStatus(me(req), parseId(req.params.spaceId), action, withReason ? req.body.reason : undefined));
  });

adminRoutes.get('/spaces/:spaceId/statement', can('studios.manage', 'studios.review', 'payouts.manage'), asyncHandler(async (req, res) => {
  res.json(await closing.closingStatement(admin.adminScope(me(req)), parseId(req.params.spaceId)));
}));
adminRoutes.post('/spaces/:spaceId/close/approve', can('studios.manage'), asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await closing.approveClose(me(req), spaceId);
  res.json(await admin.getSpace(spaceId));
}));
adminRoutes.post('/spaces/:spaceId/close/decline', can('studios.manage'), validateBody(reasonSchema), asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await closing.declineClose(me(req), spaceId, req.body.reason);
  res.json(await admin.getSpace(spaceId));
}));
adminRoutes.post('/spaces/:spaceId/publish', can('studios.manage'), status('publish'));
// A draft created by our team on an owner's behalf goes to the BG team like any other.
adminRoutes.post('/spaces/:spaceId/submit', can('studios.manage'), asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await owner.submitForReview(admin.adminScope(me(req)), spaceId);
  res.json(await admin.getSpace(spaceId));
}));
adminRoutes.post('/spaces/:spaceId/suspend', can('studios.manage'), validateBody(reasonSchema), status('suspend', true));
adminRoutes.post('/spaces/:spaceId/unsuspend', can('studios.manage'), status('unsuspend'));
adminRoutes.post('/spaces/:spaceId/verify', can('studios.review'), status('verify'));
adminRoutes.post('/spaces/:spaceId/return-to-bg', can('studios.review'), validateBody(reasonSchema), status('return_to_bg', true));
adminRoutes.post('/spaces/:spaceId/reject', can('studios.review'), validateBody(sendBackSchema), asyncHandler(async (req, res) => {
  res.json(await admin.changeStatus(me(req), parseId(req.params.spaceId), 'reject', req.body.reason || undefined, req.body.reasons));
}));
adminRoutes.post('/spaces/:spaceId/notes', can('studios.review', 'studios.manage'), validateBody(reviewNoteSchema), asyncHandler(async (req, res) => {
  const spaceId = parseId(req.params.spaceId);
  await owner.addOwnerNote(admin.adminScope(me(req)), spaceId, req.body.note);
  res.json(await admin.getSpace(spaceId));
}));

// ---------------------------------------------------------------- areas

adminRoutes.get('/localities', can('areas.manage', 'studios.manage'), asyncHandler(async (_req, res) => {
  res.json({ items: await localities.listAll() });
}));

adminRoutes.post('/localities', can('areas.manage'), validateBody(localityCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await localities.create(me(req), req.body));
}));

adminRoutes.patch('/localities/:id', can('areas.manage'), validateBody(localityUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await localities.update(me(req), parseId(req.params.id, 'Area'), req.body));
}));
// Pincodes of an area (from the official list): owners' pincodes pick the area from these.
adminRoutes.post('/localities/:id/pincodes', can('areas.manage'), validateBody(z.object({ pincode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit pincode') }).strict()), asyncHandler(async (req, res) => {
  res.json(await localities.addPincode(me(req), parseId(req.params.id, 'Area'), req.body.pincode));
}));
adminRoutes.delete('/localities/:id/pincodes/:pincode', can('areas.manage'), asyncHandler(async (req, res) => {
  if (!/^\d{6}$/.test(req.params.pincode)) throw new HttpError(400, 'Enter the 6-digit pincode', 'bad_pincode');
  res.json(await localities.removePincode(me(req), parseId(req.params.id, 'Area'), req.params.pincode));
}));

// ---------------------------------------------------------------- owners

adminRoutes.get('/owners', can('owners.manage', 'studios.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await admin.searchOwners(ownerSearchSchema.parse(req.query).q) });
}));

adminRoutes.post('/owners', can('owners.manage'), validateBody(ownerCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await admin.createOwner(me(req), req.body));
}));

// ---------------------------------------------------------------- talent search

adminRoutes.get('/talent', can('talent.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await talent.adminList(adminTalentQuerySchema.parse(req.query)) });
}));

adminRoutes.get('/talent/:id', can('talent.manage'), asyncHandler(async (req, res) => {
  res.json(await talent.adminGet(parseId(req.params.id, 'Profile')));
}));

adminRoutes.post('/talent', can('talent.manage'), validateBody(talentCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await talent.create(me(req), req.body));
}));

adminRoutes.patch('/talent/:id', can('talent.manage'), validateBody(talentUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await talent.update(me(req), parseId(req.params.id, 'Profile'), req.body));
}));

adminRoutes.put('/talent/:id/videos', can('talent.manage'), validateBody(talentVideosSchema), asyncHandler(async (req, res) => {
  res.json(await talent.replaceVideos(me(req), parseId(req.params.id, 'Profile'), req.body));
}));

for (const action of TALENT_ACTIONS) {
  adminRoutes.post(`/talent/:id/${action}`, can('talent.manage'), validateBody(talentActionSchema), asyncHandler(async (req, res) => {
    res.json(await talent.changeStatus(me(req), parseId(req.params.id, 'Profile'), action, req.body.reason));
  }));
}

adminRoutes.put('/talent/:id/badge', can('talent.manage'), validateBody(badgeSchema), asyncHandler(async (req, res) => {
  res.json(await talent.setBadge(me(req), parseId(req.params.id, 'Profile'), req.body.badge, req.body.reason));
}));

// ---------------------------------------------------------------- talent verification (Phase 3b)

adminRoutes.get('/talent/:id/verification', can('talent.manage', 'talent.kyc'), asyncHandler(async (req, res) => {
  res.json(await verification.adminVerification(parseId(req.params.id, 'Profile')));
}));

adminRoutes.post('/talent/:id/kyc', can('talent.kyc'), validateBody(kycDecisionSchema), asyncHandler(async (req, res) => {
  res.json(await verification.decideKyc(me(req), parseId(req.params.id, 'Profile'), req.body));
}));

adminRoutes.post('/talent/:id/audition', can('talent.manage'), validateBody(decisionSchema), asyncHandler(async (req, res) => {
  res.json(await verification.decideAudition(me(req), parseId(req.params.id, 'Profile'), req.body));
}));

adminRoutes.post('/talent/:id/social', can('talent.manage'), validateBody(decisionSchema), asyncHandler(async (req, res) => {
  res.json(await verification.decideSocial(me(req), parseId(req.params.id, 'Profile'), req.body));
}));

/** Streams a private file (ID, selfie, audition, portfolio) to an admin with the right permission. Views are audited. */
adminRoutes.get('/talent-media/:mediaId/file', can('talent.manage', 'talent.kyc'), asyncHandler(async (req, res) => {
  const file = await verification.mediaForAdmin(me(req), req.permissions ?? [], parseId(req.params.mediaId, 'File'), req.headers.range);
  await sendStoredFile(req, res, file, 'no-store, private');
}));

// ---------------------------------------------------------------- talent portfolio (Phase 3a)

adminRoutes.post(
  '/talent/:id/photos',
  can('talent.manage'),
  receiveFiles([{ name: 'photos', maxCount: MAX_PORTFOLIO_PHOTOS }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const paths = (files?.photos ?? []).map((f) => f.path);
      res.json(await portfolio.addPhotos({ kind: 'admin', adminId: me(req) }, parseId(req.params.id, 'Profile'), paths));
    } finally {
      cleanupUploads(files);
    }
  }),
);

adminRoutes.post(
  '/talent/:id/videos',
  can('talent.manage'),
  receiveFiles([{ name: 'video' }], MAX_VIDEO_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      res.json(await portfolio.addVideo({ kind: 'admin', adminId: me(req) }, parseId(req.params.id, 'Profile'), files?.video?.[0]?.path));
    } finally {
      cleanupUploads(files);
    }
  }),
);

adminRoutes.post('/talent-media/:mediaId/review', can('talent.manage'), validateBody(decisionSchema), asyncHandler(async (req, res) => {
  res.json(await portfolio.reviewItem(me(req), parseId(req.params.mediaId, 'File'), req.body.decision, req.body.reason));
}));

/** Keep an approved video in or out of the Showcase feed. */
adminRoutes.put('/talent-media/:mediaId/showcase', can('talent.manage'), validateBody(z.object({ show: z.boolean() }).strict()), asyncHandler(async (req, res) => {
  await showcase.setShowcaseVisibility(me(req), parseId(req.params.mediaId, 'File'), req.body.show);
  res.status(204).end();
}));

adminRoutes.delete('/talent-media/:mediaId', can('talent.manage'), asyncHandler(async (req, res) => {
  await portfolio.adminDelete(me(req), parseId(req.params.mediaId, 'File'));
  res.status(204).end();
}));

// ---------------------------------------------------------------- Get Matched

adminRoutes.get('/matches', can('matches.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await matches.adminList(adminMatchQuerySchema.parse(req.query).status) });
}));

adminRoutes.get('/matches/:id', can('matches.manage'), asyncHandler(async (req, res) => {
  res.json(await matches.adminGet(parseId(req.params.id, 'Request')));
}));

adminRoutes.put('/matches/:id/shortlist', can('matches.manage'), validateBody(shortlistSchema), asyncHandler(async (req, res) => {
  res.json(await matches.sendShortlist(me(req), parseId(req.params.id, 'Request'), req.body));
}));

adminRoutes.post('/matches/:id/close', can('matches.manage'), validateBody(closeSchema), asyncHandler(async (req, res) => {
  res.json(await matches.close(me(req), parseId(req.params.id, 'Request'), req.body.reason));
}));

// ---------------------------------------------------------------- Open gigs board

adminRoutes.get('/gigs', can('gigs.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await gigs.adminList(adminGigQuerySchema.parse(req.query).status) });
}));

adminRoutes.post('/gigs', can('gigs.manage'), validateBody(gigCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await gigs.create(me(req), req.body));
}));

adminRoutes.get('/gigs/:id', can('gigs.manage'), asyncHandler(async (req, res) => {
  res.json(await gigs.adminGet(parseId(req.params.id, 'Gig')));
}));

adminRoutes.patch('/gigs/:id', can('gigs.manage'), validateBody(gigUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await gigs.update(me(req), parseId(req.params.id, 'Gig'), req.body));
}));

for (const action of ['open', 'close', 'cancel'] as const) {
  adminRoutes.post(`/gigs/:id/${action}`, can('gigs.manage'), asyncHandler(async (req, res) => {
    res.json(await gigs.changeStatus(me(req), parseId(req.params.id, 'Gig'), action));
  }));
}

adminRoutes.post('/gigs/:id/select', can('gigs.manage'), validateBody(selectSchema), asyncHandler(async (req, res) => {
  res.json(await gigs.select(me(req), parseId(req.params.id, 'Gig'), req.body));
}));

// ---------------------------------------------------------------- Talent safety basics (rules section 21)
// Emergency contacts and police checks are for safety/verification admins only.

adminRoutes.get('/talent/:id/emergency-contacts', can('safety.manage', 'talent.kyc'), asyncHandler(async (req, res) => {
  const talentId = parseId(req.params.id, 'Profile');
  await audit(pool, me(req), 'emergency_contacts_view', 'talent', talentId);
  res.json({ items: await safetyBasics.contactsOf(talentId) });
}));

adminRoutes.put('/talent/:id/emergency-contacts', can('safety.manage', 'talent.kyc'), validateBody(emergencyContactsSchema), asyncHandler(async (req, res) => {
  res.json({ items: await safetyBasics.replaceContacts(me(req), parseId(req.params.id, 'Profile'), req.body.contacts) });
}));

adminRoutes.put('/talent/:id/police', can('safety.manage', 'talent.kyc'), validateBody(policeSchema), asyncHandler(async (req, res) => {
  const talentId = parseId(req.params.id, 'Profile');
  await safetyBasics.setPolice(me(req), talentId, req.body.verifiedUntil, req.body.note);
  res.json(await talent.adminGet(talentId));
}));

adminRoutes.delete('/talent/:id/police', can('safety.manage', 'talent.kyc'), validateBody(policeRemoveSchema), asyncHandler(async (req, res) => {
  const talentId = parseId(req.params.id, 'Profile');
  await safetyBasics.clearPolice(me(req), talentId, req.body.note);
  res.json(await talent.adminGet(talentId));
}));

// ---------------------------------------------------------------- Safety team (rules section 21)

adminRoutes.get('/incidents', can('safety.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await safety.adminList(incidentQuerySchema.parse(req.query).status) });
}));

adminRoutes.get('/incidents/:id', can('safety.manage'), asyncHandler(async (req, res) => {
  res.json(await safety.adminGet(parseId(req.params.id, 'Incident')));
}));

adminRoutes.post('/incidents/:id/note', can('safety.manage'), validateBody(noteSchema), asyncHandler(async (req, res) => {
  res.json(await safety.addNote(me(req), parseId(req.params.id, 'Incident'), req.body.note));
}));

adminRoutes.post('/incidents/:id/investigate', can('safety.manage'), validateBody(noteSchema), asyncHandler(async (req, res) => {
  res.json(await safety.investigate(me(req), parseId(req.params.id, 'Incident'), req.body.note));
}));

adminRoutes.post('/incidents/:id/resolve', can('safety.manage'), validateBody(resolveSchema), asyncHandler(async (req, res) => {
  res.json(await safety.resolve(me(req), parseId(req.params.id, 'Incident'), req.body));
}));

adminRoutes.get('/incident-files/:fileId', can('safety.manage'), asyncHandler(async (req, res) => {
  await sendStoredFile(req, res, await safety.evidenceFile(me(req), parseId(req.params.fileId, 'File'), req.headers.range), 'no-store, private');
}));

adminRoutes.get('/enquiries', can('enquiries.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await talent.listEnquiries(enquiryQuerySchema.parse(req.query).status) });
}));

adminRoutes.patch('/enquiries/:id', can('enquiries.manage'), validateBody(enquiryUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await talent.updateEnquiry(me(req), parseId(req.params.id, 'Enquiry'), req.body));
}));

// ---------------------------------------------------------------- customer care chat (support.manage)

adminRoutes.get('/support', can('support.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await support.adminList(me(req), adminSupportQuerySchema.parse(req.query).filter) });
}));

adminRoutes.post('/support/start', can('support.manage'), validateBody(adminStartSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await support.adminStart(me(req), req.body));
}));

adminRoutes.get('/support/:id', can('support.manage'), asyncHandler(async (req, res) => {
  res.json(await support.adminGet(parseId(req.params.id, 'Chat'), afterQuerySchema.parse(req.query).after));
}));

adminRoutes.post('/support/:id/messages', can('support.manage'), validateBody(messageSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await support.adminReply(me(req), parseId(req.params.id, 'Chat'), req.body.message));
}));

adminRoutes.post('/support/:id/assign', can('support.manage'), asyncHandler(async (req, res) => {
  res.json(await support.adminAssign(me(req), parseId(req.params.id, 'Chat')));
}));

adminRoutes.post('/support/:id/close', can('support.manage'), asyncHandler(async (req, res) => {
  res.json(await support.adminClose(me(req), parseId(req.params.id, 'Chat')));
}));

adminRoutes.post('/support/:id/reopen', can('support.manage'), asyncHandler(async (req, res) => {
  res.json(await support.adminReopen(me(req), parseId(req.params.id, 'Chat')));
}));

// ---------------------------------------------------------------- bookings and refunds (bookings.manage)

adminRoutes.get('/bookings', can('bookings.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await payments.adminListBookings(adminBookingsQuerySchema.parse(req.query)) });
}));

const bookingRef = (value: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return value;
};

adminRoutes.get('/bookings/:id', can('bookings.manage'), asyncHandler(async (req, res) => {
  res.json(await payments.adminGetBooking(bookingRef(req.params.id)));
}));

adminRoutes.post('/bookings/:id/cancel', can('bookings.manage'), validateBody(adminCancelSchema), asyncHandler(async (req, res) => {
  const id = bookingRef(req.params.id);
  await payments.adminCancel(me(req), id, req.body);
  res.json(await payments.adminGetBooking(id));
}));

// ---------------------------------------------------------------- weekly owner payouts (payouts.manage)

adminRoutes.get('/payouts', can('payouts.manage'), asyncHandler(async (req, res) => {
  const week = weekQuerySchema.parse(req.query).week ?? payouts.lastWeekMonday();
  res.json({ week, weeks: await payouts.payoutWeeks(), items: await payouts.adminPayouts(payouts.mondayOf(week)) });
}));

adminRoutes.post('/payouts/calculate', can('payouts.manage'), validateBody(calculateSchema), asyncHandler(async (req, res) => {
  res.json({ items: await payouts.calculateWeek(req.body.week, me(req)) });
}));

adminRoutes.post('/payouts/:id/paid', can('payouts.manage'), validateBody(markPaidSchema), asyncHandler(async (req, res) => {
  res.json(await payouts.markPaid(me(req), parseId(req.params.id, 'Payout'), req.body.reference));
}));

// ---------------------------------------------------------------- owner & property verification (properties.verify)

adminRoutes.get('/properties', can('properties.verify'), asyncHandler(async (req, res) => {
  res.json({ items: await propertyVerification.adminList(pvListSchema.parse(req.query).status) });
}));
adminRoutes.get('/properties/files/:fileId', can('properties.verify'), asyncHandler(async (req, res) => {
  const file = await propertyVerification.openFile(me(req), parseId(req.params.fileId, 'File'));
  await sendStoredFile(req, res, file, 'private, no-store');
}));
adminRoutes.get('/properties/:spaceId', can('properties.verify'), asyncHandler(async (req, res) => {
  res.json(await propertyVerification.adminGet(parseId(req.params.spaceId)));
}));
adminRoutes.post(
  '/properties/:spaceId/review',
  can('properties.verify'),
  uploadLimiter,
  receiveFiles([{ name: 'photos', maxCount: 5 }], MAX_IMAGE_BYTES),
  asyncHandler(async (req, res) => {
    const files = req.files as UploadedFiles;
    try {
      const body = pvReviewSchema.parse(req.body);
      res.json(await propertyVerification.saveReview(me(req), parseId(req.params.spaceId), body, (files?.photos ?? []).map((f) => f.path)));
    } finally {
      cleanupUploads(files);
    }
  }),
);
adminRoutes.post('/properties/:spaceId/decide', can('properties.verify'), validateBody(pvDecideSchema), asyncHandler(async (req, res) => {
  res.json(await propertyVerification.decide(me(req), parseId(req.params.spaceId), req.body));
}));

// ---------------------------------------------------------------- "space not ready" disputes (disputes.manage)

adminRoutes.get('/disputes', can('disputes.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await disputes.adminList(disputeListSchema.parse(req.query).status) });
}));
adminRoutes.get('/disputes/:id', can('disputes.manage'), asyncHandler(async (req, res) => {
  res.json(await disputes.getDispute(req.user!, parseId(req.params.id, 'Report'), true));
}));
adminRoutes.post('/disputes/:id/decide', can('disputes.manage'), validateBody(decideSchema), asyncHandler(async (req, res) => {
  res.json(await disputes.decide(me(req), parseId(req.params.id, 'Report'), req.body));
}));

// ---------------------------------------------------------------- damage claims (damage.manage)

adminRoutes.get('/damage', can('damage.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await damageClaims.adminList(damageListSchema.parse(req.query).status) });
}));
adminRoutes.get('/damage/checkin-files/:fileId', can('damage.manage'), asyncHandler(async (req, res) => {
  await sendStoredFile(req, res, await damageClaims.checkinFile(parseId(req.params.fileId, 'File')), 'private, no-store');
}));
adminRoutes.get('/damage/:id', can('damage.manage'), asyncHandler(async (req, res) => {
  res.json(await damageClaims.adminGet(parseId(req.params.id, 'Damage claim')));
}));
adminRoutes.post('/damage/:id/forward', can('damage.manage'), validateBody(damageForwardSchema), asyncHandler(async (req, res) => {
  res.json(await damageClaims.forward(me(req), parseId(req.params.id, 'Damage claim'), req.body));
}));
adminRoutes.post('/damage/:id/reject', can('damage.manage'), validateBody(damageRejectSchema), asyncHandler(async (req, res) => {
  res.json(await damageClaims.reject(me(req), parseId(req.params.id, 'Damage claim'), req.body.note));
}));
adminRoutes.post('/damage/:id/decide', can('damage.manage'), validateBody(damageDecideSchema), asyncHandler(async (req, res) => {
  res.json(await damageClaims.decide(me(req), parseId(req.params.id, 'Damage claim'), req.body));
}));

// ---------------------------------------------------------------- audit log (read-only)

adminRoutes.get('/audit', can('audit.view'), asyncHandler(async (req, res) => {
  res.json(await auditLog.adminAudit(adminAuditQuerySchema.parse(req.query)));
}));

adminRoutes.get('/audit/export.csv', can('audit.view'), asyncHandler(async (req, res) => {
  const csv = await auditLog.adminAuditCsv(adminAuditQuerySchema.parse(req.query));
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="elite-spaces-audit-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}));

/** Activity of one space, for the admins who work on spaces. */
adminRoutes.get('/spaces/:spaceId/activity', can('studios.manage', 'studios.review'), asyncHandler(async (req, res) => {
  const q = adminAuditQuerySchema.parse(req.query);
  res.json(await auditLog.adminAudit({ before: q.before, entity: 'space', entityId: parseId(req.params.spaceId) }));
}));

adminRoutes.get('/payouts/export.csv', can('payouts.manage'), asyncHandler(async (req, res) => {
  const week = payouts.mondayOf(weekQuerySchema.parse(req.query).week ?? payouts.lastWeekMonday());
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="elite-spaces-payouts-${week}.csv"`);
  res.setHeader('cache-control', 'no-store, private');
  res.send(await payouts.payoutsCsv(week));
}));

// ---------------------------------------------------------------- reviews (reviews.manage)

adminRoutes.get('/reviews', can('reviews.manage'), asyncHandler(async (req, res) => {
  res.json({ items: await reviews.adminReviews(adminReviewsQuerySchema.parse(req.query).hidden) });
}));

adminRoutes.post('/reviews/:id/hide', can('reviews.manage'), validateBody(hideReviewSchema), asyncHandler(async (req, res) => {
  await reviews.setHidden(me(req), parseId(req.params.id, 'Review'), true, req.body.reason);
  res.json({ ok: true });
}));

adminRoutes.post('/reviews/:id/unhide', can('reviews.manage'), asyncHandler(async (req, res) => {
  await reviews.setHidden(me(req), parseId(req.params.id, 'Review'), false);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- admins (super admin)

adminRoutes.get('/admins', can('admins.manage'), asyncHandler(async (_req, res) => {
  res.json({ items: await roles.listAdmins() });
}));

adminRoutes.post('/admins', can('admins.manage'), validateBody(adminCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await roles.createAdmin(me(req), req.body));
}));

adminRoutes.put('/admins/:userId/access', can('admins.manage'), validateBody(accessSchema), asyncHandler(async (req, res) => {
  res.json(await roles.setAccess(me(req), parseId(req.params.userId, 'Admin'), req.body));
}));

adminRoutes.put('/admins/:userId/permissions', can('admins.manage'), validateBody(permissionsSchema), asyncHandler(async (req, res) => {
  res.json(await roles.setPermissions(me(req), parseId(req.params.userId, 'Admin'), req.body.permissions));
}));

adminRoutes.delete('/admins/:userId', can('admins.manage'), asyncHandler(async (req, res) => {
  await roles.removeAdmin(me(req), parseId(req.params.userId, 'Admin'));
  res.status(204).end();
}));

// ---------------------------------------------------------------- FAQ chat insights (customer care)

adminRoutes.get('/faq-stats', can('support.manage'), asyncHandler(async (_req, res) => {
  res.json({ items: await faqStats() });
}));

// ---------------------------------------------------------------- roles (super admin)

adminRoutes.get('/roles', can('admins.manage'), asyncHandler(async (_req, res) => {
  res.json({ items: await roles.listRoles() });
}));
adminRoutes.post('/roles', can('admins.manage'), validateBody(roleCreateSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await roles.createRole(me(req), req.body));
}));
adminRoutes.patch('/roles/:roleId', can('admins.manage'), validateBody(roleUpdateSchema), asyncHandler(async (req, res) => {
  res.json(await roles.updateRole(me(req), parseId(req.params.roleId, 'Role'), req.body));
}));
adminRoutes.delete('/roles/:roleId', can('admins.manage'), asyncHandler(async (req, res) => {
  await roles.deleteRole(me(req), parseId(req.params.roleId, 'Role'));
  res.status(204).end();
}));
