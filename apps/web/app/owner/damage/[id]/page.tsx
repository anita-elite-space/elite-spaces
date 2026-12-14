import { notFound } from 'next/navigation';
import type { OwnerDamageClaim } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { api, ApiError } from '@/lib/api';
import { istDateTime, rupees } from '@/lib/format';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Damage claim' };

const STATUS: Record<OwnerDamageClaim['status'], string> = {
  with_team: 'Our team is checking it',
  with_customer: 'Our team is in touch with the customer',
  accepted: 'Our team is deciding',
  disputed: 'Our team is deciding',
  rejected: 'Not taken further',
  not_liable: 'Closed: customer not held responsible',
  liable: 'Approved: we are collecting it',
  paid: 'Approved and collected',
};

/** The owner sees their own claim and our team's updates only (never the customer's reply or details). */
export default async function OwnerDamagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireOwnerPage(`/owner/damage/${id}`);
  if (!/^\d{1,15}$/.test(id)) notFound();
  let c: OwnerDamageClaim;
  try {
    c = await api<OwnerDamageClaim>(`/api/owner/damage/${id}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="stack narrow">
      <BackButton href="/owner/bookings?tab=past" label="Back to bookings" />
      <h1 className="admin-title">Damage claim</h1>
      <section className="card stack">
        <div className="row">
          <span className={`badge ${c.status === 'paid' ? 'badge-ok' : c.status === 'rejected' || c.status === 'not_liable' ? 'badge-muted' : 'badge-warn'}`}>{STATUS[c.status]}</span>
          <span className="faint"><span className="booking-code">{c.bookingCode}</span> · {c.spaceName} · {istDateTime(c.startsAt)}</span>
        </div>
        <div className="dispute-part">
          <strong>You reported ({istDateTime(c.createdAt)}): {rupees(c.amountClaimedPaise)}</strong>
          {c.description && <p className="tl-text">“{c.description}”</p>}
          {c.files.length > 0 && (
            <div className="dispute-photos">
              {c.files.map((f) => (
                <a key={f.id} href={`/damage/files/${c.id}/${f.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private file streamed by our own site */}
                  <img src={`/damage/files/${c.id}/${f.id}`} alt={f.kind === 'bill' ? 'Bill' : 'Damage photo'} loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </div>
        {(c.decisionNote || c.decidedAmountPaise) && (
          <div className="dispute-part">
            <strong>Elite Spaces decided{c.decidedAmountPaise ? `: ${rupees(c.decidedAmountPaise)}` : ''}</strong>
            {c.decisionNote && <p className="tl-text">“{c.decisionNote}”</p>}
            {(c.status === 'paid' || c.status === 'liable') && <span className="faint">The amount is added to your weekly payout as “Damage compensation” once collected.</span>}
          </div>
        )}
      </section>
    </div>
  );
}
