import type { Metadata } from 'next';
import Link from 'next/link';
import { istDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Account deletion requested', robots: { index: false } };

export default async function GoodbyePage({ searchParams }: { searchParams: Promise<{ until?: string }> }) {
  const { until } = await searchParams;
  const date = until && !Number.isNaN(Date.parse(until)) ? istDate(until) : null;
  return (
    <div className="container section stack" style={{ gap: 16, maxWidth: 640, alignItems: 'flex-start' }}>
      <span style={{ fontSize: '3rem' }} aria-hidden>👋</span>
      <h1 style={{ margin: 0 }}>Your account will be deleted</h1>
      <p className="muted" style={{ margin: 0 }}>
        You have been signed out. {date ? <>We will permanently delete your data on <strong>{date}</strong>.</> : 'We will permanently delete your data in 14 days.'}
      </p>
      <p className="muted" style={{ margin: 0 }}>Changed your mind? Sign in again before then and everything will be restored.</p>
      <div className="row">
        <Link href="/signin" className="btn btn-ghost">Sign in to cancel</Link>
        <Link href="/" className="btn">Back to home</Link>
      </div>
    </div>
  );
}
