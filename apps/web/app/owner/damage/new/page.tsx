import { MAX_DAMAGE_CLAIM_PAISE, MAX_DAMAGE_PHOTOS } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { requireOwnerPage } from '@/lib/owner';
import PhotoInput from '@/components/PhotoInput';

export const metadata = { title: 'Report damage' };

/** Owner reports damage to Elite Spaces (within 24 hours of the booking ending). Never sent to the customer as written. */
export default async function ReportDamagePage({ searchParams }: { searchParams: Promise<{ booking?: string; error?: string }> }) {
  await requireOwnerPage('/owner/damage/new');
  const sp = await searchParams;
  const booking = /^[0-9a-f-]{36}$/.test(sp.booking ?? '') ? sp.booking! : null;
  return (
    <div className="stack narrow">
      <BackButton href="/owner/bookings?tab=past" label="Back to bookings" />
      <h1 className="admin-title">Report damage</h1>
      <p className="muted" style={{ margin: 0 }}>
        This goes to <strong>Elite Spaces only</strong>. Our team checks it, decides what to show the customer, and handles everything with them.
        Please do not contact the customer yourself.
      </p>
      {sp.error && <div className="alert alert-bad">{sp.error}</div>}
      {!booking ? <div className="card muted">Open this from a finished booking (within 24 hours of it ending).</div> : (
        <form action={`/owner/damage/send/${booking}`} method="post" encType="multipart/form-data" className="card stack">
          <div className="field">
            <label htmlFor="description">What was damaged? <span className="req">*</span></label>
            <textarea id="description" name="description" rows={4} required minLength={10} maxLength={1000} placeholder="e.g. One mic stand was broken and the mirror has a crack near the door." />
            <span className="faint">No phone numbers, emails or links: all contact goes through Elite Spaces.</span>
          </div>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="amountRupees">Amount to claim (₹) <span className="req">*</span></label>
            <input id="amountRupees" name="amountRupees" inputMode="numeric" required pattern="\d{3,5}" placeholder="e.g. 1200" />
            <span className="faint">₹100 to ₹{(MAX_DAMAGE_CLAIM_PAISE / 100).toLocaleString('en-IN')}. For more, chat with our team.</span>
          </div>
          <div className="field">
            <label htmlFor="photos">Photos of the damage <span className="req">*</span> <span className="faint">(1 to {MAX_DAMAGE_PHOTOS})</span></label>
            <PhotoInput id="photos" name="photos" accept="image/jpeg,image/png,image/webp" multiple required />
          </div>
          <div className="field">
            <label htmlFor="bill">Repair bill or quote <span className="faint">(optional, photo or PDF)</span></label>
            <input id="bill" name="bill" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
          </div>
          <div><button className="btn" type="submit">Send to Elite Spaces</button></div>
        </form>
      )}
    </div>
  );
}
