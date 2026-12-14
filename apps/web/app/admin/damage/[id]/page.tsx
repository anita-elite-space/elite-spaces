import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DAMAGE_CUSTOMER_FLAG_LIMIT, DAMAGE_OWNER_FLAG_LIMIT, type AdminDamageClaim } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { Flash } from '@/components/admin/Flash';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { decideDamageAction, forwardDamageAction, rejectDamageAction } from '@/lib/admin-actions';
import { DAMAGE_STATUS_TEXT, istDateTime, rupees } from '@/lib/format';

export const metadata = { title: 'Damage claim' };

export default async function DamageClaimPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  await requirePagePermission(`/admin/damage/${id}`, 'payments.manage');
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let c: AdminDamageClaim;
  try {
    c = await api<AdminDamageClaim>(`/api/admin/damage/${id}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const img = (fileId: number, alt: string) => (
    <a key={fileId} href={`/damage/files/${c.id}/${fileId}`} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- private file streamed by our own site */}
      <img src={`/damage/files/${c.id}/${fileId}`} alt={alt} loading="lazy" />
    </a>
  );
  const ownerFiles = c.adminFiles.filter((f) => f.by === 'owner');
  const customerFiles = c.adminFiles.filter((f) => f.by === 'customer');
  const decidable = ['with_customer', 'accepted', 'disputed'].includes(c.status);
  return (
    <div className="stack">
      <BackButton href="/admin/damage" label="Back to damage claims" />
      <div className="row">
        <h1 className="admin-title">Damage claim #{c.id}</h1>
        <span className="badge badge-warn">{DAMAGE_STATUS_TEXT[c.status]}</span>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="muted" style={{ margin: 0 }}>
        <Link href={`/admin/bookings/${c.bookingId}`} className="strong-link">{c.bookingCode}</Link> · {c.spaceName} · {istDateTime(c.startsAt)} ·
        Owner: {c.owner.name ?? 'No name'} (…{c.owner.phoneLast4}) · Customer: {c.customer.name ?? 'No name'} (…{c.customer.phoneLast4})
      </p>
      {c.customer.liableClaims90d >= DAMAGE_CUSTOMER_FLAG_LIMIT && <div className="alert alert-bad">This customer has {c.customer.liableClaims90d} upheld damage claims in 90 days.</div>}
      {c.ownerRejectedClaims90d >= DAMAGE_OWNER_FLAG_LIMIT && <div className="alert alert-warn">This owner has {c.ownerRejectedClaims90d} rejected damage claims in 90 days.</div>}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>What the owner reported (private: never shown to the customer as written)</h2>
        <p style={{ margin: 0 }}>Claimed <strong>{rupees(c.amountClaimedPaise)}</strong> · {istDateTime(c.createdAt)}</p>
        {c.description && <p className="tl-text">“{c.description}”</p>}
        <div className="dispute-photos">{ownerFiles.map((f) => img(f.id, f.kind === 'bill' ? 'Bill' : 'Owner photo'))}</div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Customer’s check-in photos</h2>
        {c.checkinFiles.length === 0 ? <p className="faint" style={{ margin: 0 }}>None taken.</p> : (
          <div className="dispute-photos">
            {c.checkinFiles.map((f) => (
              <a key={f.id} href={`/admin/damage/checkin/${f.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/admin/damage/checkin/${f.id}`} alt={`Check-in ${istDateTime(f.createdAt)}`} loading="lazy" />
              </a>
            ))}
          </div>
        )}
      </section>

      {c.status === 'with_team' && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Screen it</h2>
          <form action={forwardDamageAction} className="stack">
            <input type="hidden" name="id" value={c.id} />
            <span className="hours-quick-label">Photos to share with the customer</span>
            <div className="sendback-reasons">
              {ownerFiles.filter((f) => f.kind === 'photo').map((f) => (
                <label key={f.id} className="check"><input type="checkbox" name="share" value={f.id} defaultChecked /> Photo #{f.id}</label>
              ))}
            </div>
            <div className="field">
              <label htmlFor="message">Our message to the customer</label>
              <textarea id="message" name="message" rows={3} required minLength={10} maxLength={1000}
                defaultValue={`The space reports damage after your booking ${c.bookingCode}. Amount claimed: ${rupees(c.amountClaimedPaise)}. Please tell us your side.`} />
              <span className="faint">Written by us. No owner name, phone or contact details.</span>
            </div>
            <div><button className="btn" type="submit">Forward to the customer</button></div>
          </form>
          <form action={rejectDamageAction} className="row">
            <input type="hidden" name="id" value={c.id} />
            <input name="note" required minLength={3} maxLength={500} placeholder="Why not (the owner sees this)" style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-ghost" type="submit">Reject claim</button>
          </form>
        </section>
      )}

      {c.teamMessage && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Sent to the customer</h2>
          <p className="tl-text">“{c.teamMessage}”</p>
          <span className="faint">Forwarded {c.forwardedAt ? istDateTime(c.forwardedAt) : ''} · reply due {c.responseDueAt ? istDateTime(c.responseDueAt) : ''}</span>
          {c.customerResponse ? (
            <div className="dispute-part">
              <strong>Customer {c.customerResponse === 'accept' ? 'accepted' : 'disputed'} ({c.respondedAt ? istDateTime(c.respondedAt) : ''})</strong>
              {c.customerNote && <p className="tl-text">“{c.customerNote}”</p>}
              <div className="dispute-photos">{customerFiles.map((f) => img(f.id, 'Customer photo'))}</div>
            </div>
          ) : <span className="faint">No reply yet.</span>}
        </section>
      )}

      {decidable && (
        <form action={decideDamageAction} className="card stack">
          <h2 style={{ margin: 0 }}>Decide</h2>
          <input type="hidden" name="id" value={c.id} />
          <label className="check"><input type="radio" name="liable" value="yes" required /> <span><strong>Customer liable</strong>: taken from their deposit first; a payment link for anything above it</span></label>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="amount">Amount (₹, up to {rupees(c.amountClaimedPaise)})</label>
            <input id="amount" name="amount" inputMode="decimal" placeholder={String(c.amountClaimedPaise / 100)} />
          </div>
          <label className="check"><input type="radio" name="liable" value="no" /> <span><strong>Not liable</strong>: nothing to pay; the full deposit is refunded</span></label>
          <div className="field">
            <label htmlFor="dnote">Reason (both sides see it)</label>
            <textarea id="dnote" name="note" rows={2} required minLength={3} maxLength={500} />
          </div>
          <div><button className="btn" type="submit">Save decision</button></div>
        </form>
      )}
      {c.decidedAt && !decidable && (
        <p className="muted">Decided {istDateTime(c.decidedAt)}{c.decidedAmountPaise ? `: ${rupees(c.decidedAmountPaise)}` : ''}{c.paidAt ? ` · paid ${istDateTime(c.paidAt)}` : ''}.</p>
      )}
    </div>
  );
}
