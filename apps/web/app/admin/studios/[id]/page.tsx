import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminLocality, AdminSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { HoursFields } from '@/components/admin/HoursFields';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { StudioPhotoManager } from '@/components/StudioPhotoManager';
import {
  spaceClosureAction,
  saveCustomerPricesAction,
  saveEquipmentAction,
  saveHoursAction,
  deleteStudioPhotoAction,
  orderStudioPhotosAction,
  saveRulesAction,
  studioStatusAction,
  updateStudioAction,
} from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { has, requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { BackButton } from '@/components/BackButton';
import { ListEditor } from '@/components/admin/ListEditor';
import { MAX_EQUIPMENT_ITEMS, MAX_SPACE_RULES } from '@elite/shared';
import { OwnerRatesTable } from '@/components/admin/OwnerRatesTable';
import { CustomerPricesFields } from '@/components/admin/CustomerPricesFields';
import { ReviewTimeline } from '@/components/ReviewTimeline';
import { SendBackForm } from '@/components/admin/SendBackForm';
import { ReturnToBgForm } from '@/components/admin/ReturnToBgForm';
import { SpaceActivity } from '@/components/admin/SpaceActivity';
import type { AdminAuditEntry } from '@elite/shared';
import { CLOSE_REASON_LABELS } from '@elite/shared';
import { istDateTime } from '@/lib/format';

export const metadata = { title: 'Space' };

export default async function StudioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FlashMessage> }) {
  const { id } = await params;
  const perms = await requirePagePermission(`/admin/studios/${id}`, 'studios.manage', 'studios.review');
  const flash = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();

  let space: AdminSpace;
  try {
    space = await api<AdminSpace>(`/api/admin/spaces/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const canManage = has(perms, 'studios.manage');
  // A closed space is frozen for everyone; it stays readable.
  const closed = space.status === 'closed';
  const canEdit = canManage && !closed;
  const { items: activity } = await api<{ items: AdminAuditEntry[] }>(`/api/admin/spaces/${space.id}/activity`).catch(() => ({ items: [] as AdminAuditEntry[] }));
  const lastSubmit = [...space.reviewHistory].reverse().find((e) => e.kind === 'submitted');
  const ownerNote = lastSubmit?.text ?? null;
  const canReview = has(perms, 'studios.review');
  const areas = canManage
    ? (await api<{ items: AdminLocality[] }>('/api/admin/localities')).items.filter((a) => a.isActive)
    : [{ name: space.locality, city: space.city }];

  const checklist = [
    { done: Boolean(space.description), label: 'Description' },
    { done: Boolean(space.address), label: 'Address' },
    { done: space.photos.length > 0, label: 'At least one photo' },
    { done: space.openingHours.length > 0, label: 'Opening hours' },
  ];
  const ready = checklist.every((c) => c.done);
  const hidden = <input type="hidden" name="id" value={space.id} />;

  return (
    <div className="stack">
      <BackButton href="/admin/studios" label="Back to all spaces" />
      <div className="row">
        <h1 className="admin-title">{space.name}</h1>
        <SpaceStatusBadge status={space.status} />
        <div className="spacer" />
        {has(perms, 'support.manage') && (
          <Link href={`/admin/support/new?userId=${space.owner.id}&name=${encodeURIComponent(space.owner.name ?? '')}&topic=studio`} className="btn btn-ghost btn-small">Message owner</Link>
        )}
        {space.status === 'verified' && <Link href={`/spaces/${space.slug}`} className="btn btn-ghost btn-small" target="_blank">View live page ↗</Link>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {space.locality}, {space.city} · Owner: {space.owner.name ?? 'No name'} · {space.owner.phone} ·{' '}
        <Link href={`/admin/properties/${space.id}`} className="strong-link">Owner &amp; property: {space.propertyVerification.status === 'verified' ? '✔ verified' : space.propertyVerification.status.replace('_', ' ')}</Link>
      </p>
      <Flash {...flash} />
      {ownerNote && (space.status === 'pending_review' || space.status === 'bg_approved') && (
        <div className="fix-box fix-box-info"><strong>Owner&apos;s note with this review</strong><p>“{ownerNote}”</p></div>
      )}
      {space.reviewNote && space.status === 'draft' && <div className="alert alert-warn">Sent back to the owner: {space.reviewNote}</div>}

      {/* ---------------------------------------------------------- status */}
      <section className="card stack">
        <h2 style={{ margin: 0 }}>Status</h2>
        <ul className="checklist">
          {checklist.map((c) => (
            <li key={c.label} className={c.done ? 'done' : ''}>{c.done ? '✓' : '○'} {c.label}</li>
          ))}
        </ul>
        <div className="row">
          {canManage && space.status === 'draft' && (
            <form action={studioStatusAction}>
              {hidden}
              <input type="hidden" name="action" value="submit" />
              <button className="btn" type="submit" title="Every space is checked by the BG team before final approval">Send to BG team</button>
            </form>
          )}
          {space.status === 'pending_review' && (
            <span className="muted">
              With the BG team: documents, site visit and every detail. <Link href={`/admin/properties/${space.id}`}>Open BG verification</Link>
            </span>
          )}
          {canReview && space.status === 'bg_approved' && (
            <form action={studioStatusAction}>
              {hidden}
              <input type="hidden" name="action" value="verify" />
              <button className="btn" type="submit" disabled={!ready} title={ready ? undefined : 'Complete the checklist first'}>Approve &amp; publish</button>
            </form>
          )}
          {canManage && space.status === 'suspended' && (
            <form action={studioStatusAction}>
              {hidden}
              <input type="hidden" name="action" value="unsuspend" />
              <button className="btn" type="submit">Make live again</button>
            </form>
          )}
        </div>
        {space.status === 'bg_approved' && space.bgVerified && (
          <p className="faint" style={{ margin: 0 }}>
            Checked by {space.bgVerified.byName ?? 'the BG team'} on {istDateTime(space.bgVerified.at)}.
          </p>
        )}
        {canReview && (space.status === 'pending_review' || space.status === 'bg_approved') && (
          <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
            <SendBackForm spaceId={space.id} />
            {space.status === 'bg_approved' && <ReturnToBgForm spaceId={space.id} />}
          </div>
        )}
        {space.status === 'closing' && space.closeRequest && (
          <div id="closing" className="fix-box">
            <strong>{space.closeRequest.approvedAt ? 'Closure approved: waiting for upcoming bookings' : 'The owner wants to close this space'}</strong>
            <span>
              Reason: <strong>{CLOSE_REASON_LABELS[space.closeRequest.reason]}</strong>
              {space.closeRequest.note && <> · “{space.closeRequest.note}”</>} · asked {istDateTime(space.closeRequest.requestedAt)}
            </span>
            <span className="faint">
              Hidden from search, no new bookings. {space.upcomingBookings} upcoming booking{space.upcomingBookings === 1 ? '' : 's'} still go ahead
              {space.closeRequest.approvedAt ? '; it closes automatically after the last one.' : '. Approving closes it now, or after the last booking.'}
            </span>
            {canManage && !space.closeRequest.approvedAt && (
              <div className="row">
                <form action={spaceClosureAction}>
                  {hidden}
                  <input type="hidden" name="decision" value="approve" />
                  <button className="btn" type="submit">Approve closure</button>
                </form>
                <form action={spaceClosureAction} className="row" style={{ flex: 1 }}>
                  {hidden}
                  <input type="hidden" name="decision" value="decline" />
                  <input name="reason" required minLength={3} maxLength={500} placeholder="Why not (the owner sees this)" style={{ flex: 1, minWidth: 200 }} />
                  <button className="btn btn-ghost" type="submit">Decline</button>
                </form>
              </div>
            )}
          </div>
        )}
        {canManage && space.status === 'verified' && (
          <form action={studioStatusAction} className="row">
            {hidden}
            <input type="hidden" name="action" value="suspend" />
            <input name="reason" required minLength={3} maxLength={500} placeholder="Reason for suspending" style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-danger" type="submit">Suspend</button>
          </form>
        )}
      </section>

      {closed && (
        <div className="alert alert-info">
          This space is closed. Everything is kept for the records and can&apos;t be changed.{' '}
          <Link href={`/admin/studios/${space.id}/statement`}>View closing statement</Link>
        </div>
      )}

      <fieldset disabled={!canEdit} className="plain-fieldset stack">
        {!canManage && !closed && <div className="alert alert-warn">You can view this space but not edit it.</div>}

        {/* ---------------------------------------------------------- details */}
        <form id="details" action={updateStudioAction} className="card stack">
          <h2 style={{ margin: 0 }}>Details</h2>
          {hidden}
          <StudioDetailsFields space={space} areas={areas} admin />
          <div><button className="btn" type="submit">Save details</button></div>
        </form>

        {/* ---------------------------------------------------------- customer prices (below Details) */}
        <OwnerRatesTable rates={space.ownerRates} pricePerHourPaise={space.pricePerHourPaise} />

        <form id="prices" action={saveCustomerPricesAction} className="card stack">
          <h2 style={{ margin: 0 }}>Customer prices by time</h2>
          <p className="faint" style={{ margin: 0 }}>
            What customers pay for each slot. Weekdays: morning before 12 pm, afternoon 12–5 pm, evening from 5 pm; weekend all day Sat and Sun.
            Packages apply automatically when cheaper. Owners never see these prices.
          </p>
          <fieldset disabled={!canEdit} className="plain-fieldset stack">
            {hidden}
            <CustomerPricesFields prices={space.prices} ownerRates={space.ownerRates} basePerHourPaise={space.pricePerHourPaise} depositPaise={space.depositPaise} />
            <div><button className="btn" type="submit">Save customer prices</button></div>
          </fieldset>
        </form>

        {/* ---------------------------------------------------------- hours */}
        <form id="hours" action={saveHoursAction} className="card stack">
          <h2 style={{ margin: 0 }}>Opening hours</h2>
          <p className="faint" style={{ margin: 0 }}>India time. Choose “Closed” for days the space is shut.</p>
          {hidden}
          <HoursFields hours={space.openingHours} />
          <div><button className="btn" type="submit">Save hours</button></div>
        </form>

        {/* ---------------------------------------------------------- photos */}
        <section id="photos" className="card stack">
          <h2 style={{ margin: 0 }}>Photos</h2>
          <StudioPhotoManager
            spaceId={space.id}
            photos={space.photos}
            uploadUrl={`/admin/studios/${space.id}/photos`}
            orderAction={orderStudioPhotosAction}
            deleteAction={deleteStudioPhotoAction}
          />
        </section>

        <div className="two-col">
          {/* ---------------------------------------------------------- equipment */}
          <form id="equipment" action={saveEquipmentAction} className="card stack">
            <h2 style={{ margin: 0 }}>Equipment</h2>
            <p className="faint" style={{ margin: 0 }}>Tap what the space has, or add your own. Use − and + for quantities.</p>
            {hidden}
            <ListEditor kind="equipment" initial={space.equipment.map((e) => ({ name: e.name, quantity: e.quantity }))} spaceType={space.spaceType} max={MAX_EQUIPMENT_ITEMS} />
            <div><button className="btn" type="submit">Save equipment</button></div>
          </form>

          {/* ---------------------------------------------------------- rules */}
          <form id="rules" action={saveRulesAction} className="card stack">
            <h2 style={{ margin: 0 }}>House rules</h2>
            <p className="faint" style={{ margin: 0 }}>Tap common rules, or add your own.</p>
            {hidden}
            <ListEditor kind="rules" initial={space.rules.map((r) => ({ name: r, quantity: 1 }))} max={MAX_SPACE_RULES} />
            <div><button className="btn" type="submit">Save rules</button></div>
          </form>
        </div>
      </fieldset>
      <section id="review-history" className="card stack">
        <h2 style={{ margin: 0 }}>Review history and notes</h2>
        <ReviewTimeline entries={space.reviewHistory} viewer="admin" />
      </section>
      <SpaceActivity items={activity} spaceId={space.id} canSeeFullLog={has(perms, 'audit.view')} />
    </div>
  );
}
