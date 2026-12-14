// Razorpay: orders, refunds and webhook signatures.
// With keys (production, or when you add test keys) the real Razorpay API is used.
// Without keys (development and tests) a fake Razorpay keeps everything in memory: no real money moves.
// Secrets come only from the environment (.env), never from code or logs.
import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env';
import { RAZORPAY_FEE_BPS } from '@elite/shared';

export interface GatewayPayment {
  id: string;
  orderId: string | null;
  amountPaise: number;
  /** Razorpay's fee including GST, in paise (null until Razorpay has calculated it). */
  feePaise: number | null;
  method: string | null;
  status: string;
}

export interface GatewayRefund {
  id: string;
  amountPaise: number;
  status: string;
  notes: Record<string, string>;
}

export interface PaymentGateway {
  readonly isFake: boolean;
  /** Public key for Razorpay Checkout in the browser (null for the fake). */
  readonly keyId: string | null;
  createOrder(o: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  createRefund(paymentId: string, r: { amountPaise: number; notes: Record<string, string> }): Promise<GatewayRefund>;
  listRefunds(paymentId: string): Promise<GatewayRefund[]>;
  /** A payment link (damage claims): the customer pays it on Razorpay's page; a payment_link.paid webhook follows. */
  createPaymentLink(l: { amountPaise: number; description: string; referenceId: string; notes: Record<string, string> }): Promise<{ id: string; url: string }>;
}

const asRefund = (r: { id: string; amount?: number | string; status?: string; notes?: unknown }): GatewayRefund => ({
  id: r.id,
  amountPaise: Number(r.amount ?? 0),
  status: String(r.status ?? ''),
  notes: (r.notes && typeof r.notes === 'object' ? r.notes : {}) as Record<string, string>,
});

class RealGateway implements PaymentGateway {
  readonly isFake = false;
  private client: Razorpay;
  constructor(readonly keyId: string, secret: string) {
    this.client = new Razorpay({ key_id: keyId, key_secret: secret });
  }
  async createOrder(o: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    const order = await this.client.orders.create({ amount: o.amountPaise, currency: 'INR', receipt: o.receipt, notes: o.notes });
    return { id: order.id };
  }
  async fetchPayment(paymentId: string): Promise<GatewayPayment> {
    const p = await this.client.payments.fetch(paymentId);
    return {
      id: p.id,
      orderId: p.order_id ?? null,
      amountPaise: Number(p.amount),
      feePaise: p.fee === undefined || p.fee === null ? null : Number(p.fee),
      method: p.method ? String(p.method) : null,
      status: String(p.status),
    };
  }
  async createRefund(paymentId: string, r: { amountPaise: number; notes: Record<string, string> }) {
    return asRefund(await this.client.payments.refund(paymentId, { amount: r.amountPaise, speed: 'normal', notes: r.notes }));
  }
  async listRefunds(paymentId: string) {
    const res = await this.client.payments.fetchMultipleRefund(paymentId, {});
    return (res.items ?? []).map(asRefund);
  }
  async createPaymentLink(l: { amountPaise: number; description: string; referenceId: string; notes: Record<string, string> }) {
    // Razorpay sends no SMS/email itself: we tell the customer in the app (no contact details leave our system).
    // No personal details go to Razorpay with the link: the customer pays on Razorpay's page from the app.
    const link = await this.client.paymentLink.create({
      amount: l.amountPaise, currency: 'INR', description: l.description, reference_id: l.referenceId, notes: l.notes,
      customer: { name: 'Elite Spaces customer' }, notify: { sms: false, email: false }, reminder_enable: false,
    });
    return { id: link.id, url: link.short_url };
  }
}

/** Razorpay's usual charge for the fake: 2% plus 18% GST on it, rounded to whole paise. */
export const fakeFee = (amountPaise: number) => Math.round((amountPaise * RAZORPAY_FEE_BPS) / 10_000);

export class FakeGateway implements PaymentGateway {
  readonly isFake = true;
  readonly keyId = null;
  readonly orders = new Map<string, { amountPaise: number; receipt: string; notes: Record<string, string> }>();
  readonly payments = new Map<string, GatewayPayment>();
  readonly refunds = new Map<string, GatewayRefund[]>();
  /** Tests: make the next createRefund calls fail (e.g. Razorpay is down). */
  failNextRefunds = 0;

  async createOrder(o: { amountPaise: number; receipt: string; notes: Record<string, string> }) {
    const id = `order_FAKE${crypto.randomBytes(7).toString('hex')}`;
    this.orders.set(id, o);
    return { id };
  }
  /** A customer "pays" an order (used by Simulate payment and tests). */
  pay(orderId: string, opts: { amountPaise?: number; method?: string } = {}): GatewayPayment {
    const order = this.orders.get(orderId);
    const amountPaise = opts.amountPaise ?? order?.amountPaise ?? 0;
    const payment: GatewayPayment = {
      id: `pay_FAKE${crypto.randomBytes(7).toString('hex')}`,
      orderId,
      amountPaise,
      feePaise: fakeFee(amountPaise),
      method: opts.method ?? 'upi',
      status: 'captured',
    };
    this.payments.set(payment.id, payment);
    return payment;
  }
  async fetchPayment(paymentId: string) {
    const p = this.payments.get(paymentId);
    if (!p) throw new Error('payment not found');
    return p;
  }
  async createRefund(paymentId: string, r: { amountPaise: number; notes: Record<string, string> }) {
    if (this.failNextRefunds > 0) {
      this.failNextRefunds -= 1;
      throw new Error('Razorpay is not reachable (fake)');
    }
    const refund: GatewayRefund = { id: `rfnd_FAKE${crypto.randomBytes(7).toString('hex')}`, amountPaise: r.amountPaise, status: 'processed', notes: r.notes };
    this.refunds.set(paymentId, [...(this.refunds.get(paymentId) ?? []), refund]);
    return refund;
  }
  async listRefunds(paymentId: string) {
    return this.refunds.get(paymentId) ?? [];
  }
  readonly links = new Map<string, { amountPaise: number; referenceId: string; notes: Record<string, string> }>();
  async createPaymentLink(l: { amountPaise: number; description: string; referenceId: string; notes: Record<string, string> }) {
    const id = `plink_FAKE${crypto.randomBytes(7).toString('hex')}`;
    this.links.set(id, l);
    return { id, url: `fake-razorpay://pay/${id}` };
  }
  /** A customer "pays" a payment link (Simulate payment in development, and tests). */
  payLink(linkId: string): GatewayPayment {
    const link = this.links.get(linkId);
    const amountPaise = link?.amountPaise ?? 0;
    const payment: GatewayPayment = { id: `pay_FAKE${crypto.randomBytes(7).toString('hex')}`, orderId: null, amountPaise, feePaise: fakeFee(amountPaise), method: 'upi', status: 'captured' };
    this.payments.set(payment.id, payment);
    return payment;
  }
}

export const gateway: PaymentGateway =
  env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? new RealGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET) : new FakeGateway();

/** Webhook secret. Development/tests without keys use a fixed local value (production requires the real one). */
export const webhookSecret = () => env.RAZORPAY_WEBHOOK_SECRET ?? (env.NODE_ENV === 'production' ? '' : 'local-dev-webhook-secret');

export function signWebhook(rawBody: Buffer | string): string {
  return crypto.createHmac('sha256', webhookSecret()).update(rawBody).digest('hex');
}

/** Razorpay signs the raw request body with the webhook secret (HMAC-SHA256, hex). Constant-time compare. */
export function verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
  const secret = webhookSecret();
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(signWebhook(rawBody), 'hex');
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
