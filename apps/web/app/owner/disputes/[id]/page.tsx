import { notFound } from 'next/navigation';
import { MAX_DISPUTE_PHOTOS, type BookingDispute } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { DisputeDetails } from '@/components/DisputeDetails';
import { Flash } from '@/components/admin/Flash';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';
import PhotoInput from '@/components/PhotoInput';

export const metadata = { title: 'Customer report' };

export default async function OwnerDisputePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  await requireOwnerPage(`/owner/disputes/${id}`);
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let d: BookingDispute;
  try {
    d = await api<BookingDispute>(`/api/disputes/${id}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="stack">
      <BackButton href="/owner/bookings" label="Back to bookings" />
      <h1 className="admin-title">Customer report</h1>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card stack">
        <DisputeDetails d={d} viewer="owner" />
      </section>
      {d.status === 'open' && !d.ownerReply && (
        <form action={`/owner/disputes/${d.id}/reply`} method="post" encType="multipart/form-data" className="card stack">
          <h2 style={{ margin: 0 }}>Your side</h2>
          <p className="faint" style={{ margin: 0 }}>You can reply once. Add photos that show the space was ready if you have them. Our team decides soon.</p>
          <div className="field">
            <label htmlFor="reply">Reply</label>
            <textarea id="reply" name="reply" rows={3} required minLength={3} maxLength={1000} placeholder="e.g. We cleaned at 9:40; photo attached." />
          </div>
          <div className="field">
            <label htmlFor="photos">Photos <span className="faint">(optional, up to {MAX_DISPUTE_PHOTOS})</span></label>
            <PhotoInput id="photos" name="photos" accept="image/jpeg,image/png,image/webp" multiple />
          </div>
          <div><button className="btn" type="submit">Send reply</button></div>
        </form>
      )}
      {d.status === 'open' && d.ownerReply && <p className="muted">Thanks, our team has your reply and will decide soon.</p>}
    </div>
  );
}
