import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth, requireNotSuspended } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { bookingIdSchema, holdSchema, rescheduleOptionsSchema, rescheduleSchema, type HoldBody } from './schema';
import * as reschedule from './reschedule';
import { cancelHold, createHold, getBookingForUser, listMyBookings } from './service';
import * as payments from '../payments/service';
import { cancelPaidSchema } from '../payments/schema';
import { reportHandlers } from '../disputes/routes';
import { checkinHandlers } from '../damageClaims/routes';
import { requireBookingsOpen } from '../../config/launch';

export const bookingRoutes = Router();
bookingRoutes.use(requireAuth);

// "Space not ready / not clean" report (multipart: issue, note, 1-3 photos).
bookingRoutes.post('/:id/dispute', ...reportHandlers);
// Optional check-in photos of the space's condition (only our team sees them).
bookingRoutes.post('/:id/checkin', ...checkinHandlers);

const parseId = (value: string) => {
  const id = bookingIdSchema.safeParse(value);
  if (!id.success) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return id.data;
};

// POST /api/bookings/hold  { spaceId, startsAt, durationMinutes } -> 201 held for 10 minutes, or 409 slot_taken
bookingRoutes.post(
  '/hold',
  requireBookingsOpen,
  requireNotSuspended,
  validateBody(holdSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as HoldBody;
    res.status(201).json(await createHold({ userId: req.user!.id, ...body }));
  }),
);

bookingRoutes.get(
  '/mine',
  asyncHandler(async (req, res) => {
    res.json({ items: await listMyBookings(req.user!.id) });
  }),
);

bookingRoutes.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getBookingForUser(parseId(req.params.id), req.user!));
  }),
);

// Rescheduling (customer): free start times for one day, move / ask to move, withdraw a pending request.
bookingRoutes.get(
  '/:id/reschedule-options',
  asyncHandler(async (req, res) => {
    const { date } = rescheduleOptionsSchema.parse(req.query);
    res.json(await reschedule.rescheduleOptions(parseId(req.params.id), req.user!.id, date));
  }),
);
bookingRoutes.post(
  '/:id/reschedule',
  requireBookingsOpen,
  requireNotSuspended,
  validateBody(rescheduleSchema),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const result = await reschedule.requestReschedule(id, req.user!.id, req.body.startsAt);
    res.json({ ...result, booking: await getBookingForUser(id, req.user!) });
  }),
);
bookingRoutes.post(
  '/:id/reschedule/cancel',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    await reschedule.cancelRescheduleRequest(id, req.user!.id);
    res.json(await getBookingForUser(id, req.user!));
  }),
);

// GET /api/bookings/:id/cancel-preview -> how much the customer gets back if they cancel now
bookingRoutes.get(
  '/:id/cancel-preview',
  asyncHandler(async (req, res) => {
    res.json(await payments.cancelPreview(req.user!.id, parseId(req.params.id)));
  }),
);

// POST /api/bookings/:id/cancel  -> a hold is simply released; a paid booking needs { expectedRefundPaise } from the preview
bookingRoutes.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (req.body && typeof req.body.expectedRefundPaise !== 'undefined') {
      const { expectedRefundPaise } = cancelPaidSchema.parse(req.body);
      await payments.cancelPaidBooking(req.user!.id, id, expectedRefundPaise);
      res.json(await getBookingForUser(id, req.user!));
      return;
    }
    res.json(await cancelHold(id, req.user!.id));
  }),
);
