import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { REVIEW_COMMENT_MAX, type BookingView } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import { createReviewAction } from '@/lib/actions';
import { istDate } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata: Metadata = { title: 'Rate your session', robots: { index: false } };

const LABELS = ['', 'Poor', 'Not great', 'Good', 'Very good', 'Excellent'];

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}/review`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  let b: BookingView;
  try {
    b = await api<BookingView>(`/api/bookings/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  if (!b.canReview) redirect(`/bookings/${id}`);

  return (
    <div className="container section stack" style={{ maxWidth: 560 }}>
      <BackButton href={`/bookings/${id}`} label="Back to the booking" />
      <div className="page-head">
        <div>
          <h1 className="page-title">Rate your session</h1>
          <p className="page-sub">{b.spaceName} · {istDate(b.startsAt)}. Your review helps other creators choose.</p>
        </div>
      </div>
      {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
      <form action={createReviewAction} className="card stack">
        <input type="hidden" name="bookingId" value={id} />
        <fieldset className="plain-fieldset">
          <legend className="sr-only">Stars</legend>
          <div className="star-picker">
            {[5, 4, 3, 2, 1].map((n) => (
              <span key={n} className="star-option">
                <input type="radio" id={`star-${n}`} name="rating" value={n} required />
                <label htmlFor={`star-${n}`} title={LABELS[n]}>★<span className="sr-only">{n} stars, {LABELS[n]}</span></label>
              </span>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="comment">Tell others about it (optional)</label>
          <textarea id="comment" name="comment" rows={4} maxLength={REVIEW_COMMENT_MAX} placeholder="Floor, sound, cleanliness, how easy it was to find…" />
        </div>
        <p className="faint" style={{ margin: 0 }}>Shown with your first name only. Please don’t include phone numbers, emails or social handles.</p>
        <div><button className="btn btn-gradient" type="submit">Post review</button></div>
      </form>
    </div>
  );
}
