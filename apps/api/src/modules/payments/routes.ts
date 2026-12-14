import { Router } from 'express';
import { env } from '../../config/env';
import { asyncHandler } from '../../middleware/asyncHandler';
import { requireAuth, requireNotSuspended } from '../../middleware/auth';
import { HttpError } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';
import { gateway } from '../../integrations/razorpay';
import { orderSchema } from './schema';
import * as payments from './service';
import { requireBookingsOpen } from '../../config/launch';

export const paymentRoutes = Router();

// POST /api/payments/order { bookingId } -> what the browser needs to open Razorpay Checkout
paymentRoutes.post('/order', requireAuth, requireNotSuspended, requireBookingsOpen, validateBody(orderSchema), asyncHandler(async (req, res) => {
  res.json(await payments.createOrder(req.user!.id, req.body.bookingId));
}));

// Development only, without Razorpay keys: pay with the fake Razorpay (a signed test webhook).
paymentRoutes.post('/simulate', requireAuth, requireBookingsOpen, validateBody(orderSchema), asyncHandler(async (req, res) => {
  if (env.NODE_ENV === 'production' || !gateway.isFake) throw new HttpError(404, 'Not found', 'not_found');
  res.json({ result: await payments.simulatePayment(req.user!.id, req.body.bookingId) });
}));

/** Razorpay webhook (mounted with the raw body in app.ts). Answers 200 quickly; repeats are ignored. */
export const webhookRouter = Router();
webhookRouter.post('/', asyncHandler(async (req, res) => {
  const signature = String(req.headers['x-razorpay-signature'] ?? '');
  const eventId = req.headers['x-razorpay-event-id'] ? String(req.headers['x-razorpay-event-id']) : undefined;
  if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'Invalid body', 'bad_body');
  res.json({ result: await payments.handleWebhook(req.body, signature, eventId) });
}));
