import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { DISPUTE_ISSUES, DISPUTE_ISSUE_LABELS, MAX_DISPUTE_PHOTOS, type BookingView } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { api, ApiError, getMe } from '@/lib/api';
import { istDateTime } from '@/lib/format';
import PhotoInput from '@/components/PhotoInput';

export const metadata: Metadata = { title: 'Report a problem with the space', robots: { index: false } };

/** "Space not clean / not ready": 15 min before to 30 min after the start, with 1-3 photos. */
export default async function ReportSpacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!(await getMe())) redirect(`/signin?next=/bookings/${encodeURIComponent(id)}/report`);
  let b: BookingView;
  try {
    b = await api<BookingView>(`/api/bookings/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="stack narrow">
      <BackButton href={`/bookings/${b.id}`} label="Back to the booking" />
      <div>
        <h1 className="page-title">Space not ready?</h1>
        <p className="page-sub">{b.spaceName} · <span className="booking-code">{b.code}</span> · {istDateTime(b.startsAt)}</p>
      </div>
      {sp.error && <div className="alert alert-bad">{sp.error}</div>}
      {!b.canReportIssue ? (
        <div className="card muted">
          {b.dispute ? 'You have already reported this booking. We will update you here.' : 'Problems can be reported from 15 minutes before to 30 minutes after the start. Please chat with us in Help & support.'}
        </div>
      ) : (
        <form action={`/bookings/${b.id}/report/send`} method="post" encType="multipart/form-data" className="card stack">
          <fieldset className="plain-fieldset stack" style={{ gap: 6 }}>
            <legend className="hours-quick-label">What is wrong?</legend>
            {DISPUTE_ISSUES.map((i, n) => (
              <label key={i} className="check"><input type="radio" name="issue" value={i} required defaultChecked={n === 0} /> {DISPUTE_ISSUE_LABELS[i]}</label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor="note">Tell us more <span className="faint">(optional)</span></label>
            <textarea id="note" name="note" rows={3} maxLength={1000} placeholder="e.g. The floor was dusty and the bins were full when we arrived at 10:00." />
          </div>
          <div className="field">
            <label htmlFor="photos">Photos of the problem <span className="faint">(1 to {MAX_DISPUTE_PHOTOS}, required)</span></label>
            <PhotoInput id="photos" name="photos" accept="image/jpeg,image/png,image/webp" capture="environment" multiple required />
            <span className="faint">Only you, the space and our team can see them. We remove hidden location data.</span>
          </div>
          <p className="faint" style={{ margin: 0 }}>
            The space can reply, and our team decides quickly. If we agree, you get a full refund (or a partial one if only part of your time was affected).
          </p>
          <div><button className="btn btn-danger" type="submit">Send report</button></div>
        </form>
      )}
    </div>
  );
}
