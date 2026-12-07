import Razorpay from 'razorpay';
import crypto from 'node:crypto';
import { env } from '../config/env';

export const razorpay = new Razorpay({ key_id: env.RAZORPAY_KEY_ID ?? '', key_secret: env.RAZORPAY_KEY_SECRET ?? '' });

export function verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
  const expected = crypto.createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET ?? '').update(rawBody).digest('hex');
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
