import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { bookingIdSchema, holdSchema, type HoldBody } from './schema';
import { cancelHold, createHold, getBookingForUser, listMyBookings } from './service';

export const bookingRoutes = Router();
bookingRoutes.use(requireAuth);

const parseId = (value: string) => {
  const id = bookingIdSchema.safeParse(value);
  if (!id.success) throw new HttpError(404, 'Booking not found', 'booking_not_found');
  return id.data;
};

// POST /api/bookings/hold  { spaceId, startsAt, durationMinutes } -> 201 held for 10 minutes, or 409 slot_taken
bookingRoutes.post(
  '/hold',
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

bookingRoutes.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    res.json(await cancelHold(parseId(req.params.id), req.user!.id));
  }),
);
