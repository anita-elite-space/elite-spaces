import { Router } from 'express';

export const paymentRoutes = Router();
// Planned endpoints:
// POST /order     - create Razorpay order for a held booking
// POST /webhook   - raw body, verify signature, ignore repeats

export const webhookRouter = Router();
// TODO: verify X-Razorpay-Signature with the raw body, insert payment event once (unique razorpay_payment_id), then confirm the booking.
