'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cancelHoldAction } from '@/lib/actions';

/** Live mm:ss countdown to the hold's expiry; refreshes the page when it runs out. */
export function Countdown({ until }: { until: string }) {
  const router = useRouter();
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, end - Date.now());
      setLeft(ms);
      if (ms === 0) {
        clearInterval(t);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [end, router]);
  const s = Math.ceil(left / 1000);
  return (
    <span className="countdown" aria-live="polite">
      {String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

export function CancelHoldButton({ bookingId, small = false }: { bookingId: string; small?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="stack" style={{ gap: 4 }}>
      <button
        type="button"
        className={`btn btn-danger${small ? ' btn-small' : ''}`}
        disabled={pending}
        onClick={() => {
          if (!confirm('Release this slot?')) return;
          start(async () => {
            const res = await cancelHoldAction(bookingId);
            if (!res.ok) setError(res.message);
            router.refresh();
          });
        }}
      >
        {pending ? 'Releasing…' : 'Cancel hold'}
      </button>
      {error && <span className="faint">{error}</span>}
    </span>
  );
}
