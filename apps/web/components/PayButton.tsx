'use client';
// "Pay" for a held booking. Opens Razorpay Checkout (UPI, cards, net banking). The booking is confirmed only
// when Razorpay's webhook reaches our server, so after paying we show "Confirming…" and reload until it is.
// In development without Razorpay keys, a "Simulate payment" button takes its place.
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { PaymentOrder } from '@elite/shared';
import { createPaymentOrderAction, simulatePaymentAction } from '@/lib/actions';

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpayInstance { open(): void; on(event: string, cb: (r: unknown) => void): void }
declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const script = existing ?? Object.assign(document.createElement('script'), { src: CHECKOUT_SRC, async: true });
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Razorpay could not be loaded')));
    if (!existing) document.body.appendChild(script);
  });
}

const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

export function PayButton({ bookingId, amountPaise }: { bookingId: string; amountPaise: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fakeOrder, setFakeOrder] = useState<PaymentOrder | null>(null);
  const [confirming, setConfirming] = useState(false);
  const polls = useRef(0);

  // After paying: reload every 2 seconds (up to 2 minutes) until the webhook has confirmed the booking.
  useEffect(() => {
    if (!confirming) return;
    const t = setInterval(() => {
      polls.current += 1;
      if (polls.current > 60) {
        clearInterval(t);
        setConfirming(false);
        setError('We are still waiting for Razorpay to confirm. If money left your account, it will either confirm here soon or be refunded automatically.');
        return;
      }
      router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [confirming, router]);

  const pay = () =>
    start(async () => {
      setError(null);
      const res = await createPaymentOrderAction(bookingId);
      if (!res.ok) return setError(res.message);
      const order = res.data;
      if (order.isFake) return setFakeOrder(order);
      try {
        await loadCheckout();
      } catch {
        return setError('The payment window could not be opened. Check your internet connection and try again.');
      }
      const rzp = new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'Elite Spaces',
        description: order.description,
        prefill: { contact: order.contact },
        theme: { color: '#6d28d9' },
        handler: () => setConfirming(true),
        modal: { ondismiss: () => setError(null) },
      });
      rzp.on('payment.failed', () => setError('The payment did not go through. You can try again while your slot is held.'));
      rzp.open();
    });

  const simulate = () =>
    start(async () => {
      const res = await simulatePaymentAction(bookingId);
      if (!res.ok) return setError(res.message);
      setConfirming(true);
      router.refresh();
    });

  if (confirming) {
    return <p className="pay-confirming" role="status"><span className="spinner" aria-hidden /> Confirming your payment with Razorpay…</p>;
  }
  return (
    <div className="stack" style={{ gap: 8, alignItems: 'center' }}>
      {fakeOrder ? (
        <div className="dev-pay">
          <strong>🧪 Development mode</strong>
          <span className="faint">Razorpay keys are not set, so no real payment window opens. Simulate a successful UPI payment:</span>
          <button className="btn" type="button" onClick={simulate} disabled={pending}>
            {pending ? 'Paying…' : `Simulate payment of ${rupees(amountPaise)}`}
          </button>
        </div>
      ) : (
        <button className="btn btn-gradient btn-big" type="button" onClick={pay} disabled={pending}>
          {pending ? 'Opening…' : `Pay ${rupees(amountPaise)}`}
        </button>
      )}
      <span className="faint">🔒 UPI, cards and net banking via Razorpay. Your slot stays held while you pay.</span>
      {error && <p className="alert alert-bad" role="alert" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}
