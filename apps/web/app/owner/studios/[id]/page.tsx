import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Locality, OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { HoursFields } from '@/components/admin/HoursFields';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { StudioPhotoManager } from '@/components/StudioPhotoManager';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';
import {
  deleteOwnerPhotoAction,
  orderOwnerPhotosAction,
  saveOwnerEquipmentAction,
  saveOwnerRatesAction,
  saveOwnerHoursAction,
  saveOwnerRulesAction,
  submitOwnerStudioAction,
  closeOwnerSpaceAction,
  cancelCloseOwnerSpaceAction,
  deleteOwnerSpaceAction,
  addOwnerSpaceNoteAction,
  updateOwnerStudioAction,
} from '@/lib/owner-actions';
import { BackButton } from '@/components/BackButton';
import { ListEditor } from '@/components/admin/ListEditor';
import { MAX_EQUIPMENT_ITEMS, MAX_SPACE_RULES } from '@elite/shared';
import { OwnerRatesFields } from '@/components/owner/OwnerRatesFields';
import { REQUIRED_PRICE_SLOTS } from '@elite/shared';
import { openSendBack, ReviewTimeline } from '@/components/ReviewTimeline';
import { REVIEW_NOTE_MAX, SEND_BACK_REASON_LABELS, SEND_BACK_REASON_SECTIONS } from '@elite/shared';
import { CLOSE_REASONS, CLOSE_REASON_LABELS } from '@elite/shared';
import { istDateTime } from '@/lib/format';
import { PropertyVerificationCard } from '@/components/owner/PropertyVerificationCard';

export const metadata = { title: 'Space' };

export default async function OwnerStudioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/studios');
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let space: OwnerSpace;
  try {
    space = await api<OwnerSpace>(`/api/owner/spaces/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const { items: areas } = await api<{ items: Locality[] }>('/api/localities', { auth: false });

  const checklist = [
    { done: Boolean(space.description), label: 'Description', href: '#details' },
    { done: Boolean(space.address), label: 'Address', href: '#details' },
    { done: Boolean(space.areaSqft && space.capacity), label: 'Area and seating', href: '#details' },
    { done: Boolean(space.accessNote?.trim()), label: 'Key and entry', href: '#details' },
    { done: space.ownerTermsAccepted, label: 'Owner terms accepted', href: '#details' },
    { done: space.propertyVerification.missing.length === 0, label: 'Verification documents uploaded', href: '#verification' },
    { done: space.openingHours.length > 0, label: 'Opening hours', href: '#hours' },
    { done: REQUIRED_PRICE_SLOTS.every((s) => space.ownerRates.some((r) => r.slot === s)) && space.pricingTermsAccepted, label: 'Expected rates', href: '#rates' },
    { done: space.photos.length > 0, label: 'At least one photo', href: '#photos' },
  ];
  const ready = checklist.every((c) => c.done);
  const fixes = openSendBack(space.reviewHistory);
  const hidden = <input type="hidden" name="id" value={space.id} />;
  // A closed space is frozen: everything stays visible for the owner's records, but nothing can be changed.
  const closed = space.status === 'closed';

  return (
    <div className="stack">
      <BackButton href="/owner/studios" label="Back to my spaces" />
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="admin-title">{space.name}</h1>
            <SpaceStatusBadge status={space.status} />
          </div>
          <p className="page-sub">{space.locality}, {space.city}</p>
        </div>
        <div className="page-actions">
          <Link href={`/owner/calendar?space=${space.id}`} className="btn btn-ghost btn-small">Calendar</Link>
          {space.status === 'verified' && <Link href={`/spaces/${space.slug}`} className="btn btn-ghost btn-small" target="_blank">View live page ↗</Link>}
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      {fixes && space.status === 'draft' && (
        <div className="fix-box">
          <strong>Our team asked for a few changes</strong>
          {fixes.reasons.length > 0 && (
            <ul>
              {fixes.reasons.map((r) => (
                <li key={r}><a href={`#${SEND_BACK_REASON_SECTIONS[r]}`}>{SEND_BACK_REASON_LABELS[r]}</a></li>
              ))}
            </ul>
          )}
          {fixes.text && <p>“{fixes.text}”</p>}
          <span className="faint">Make the changes, then tap <strong>Send for review</strong> again. You can also <a href="#review-history">reply to our team</a>.</span>
        </div>
      )}

      {space.status === 'draft' && (
        <section className="card stack">
          <h2 className="card-title">Get ready for review <span className="faint" style={{ fontWeight: 600, fontSize: '0.9rem' }}>{checklist.filter((c) => c.done).length} of {checklist.length} done</span></h2>
          <ul className="checklist">
            {checklist.map((c) => (
              <li key={c.label} className={c.done ? 'done' : ''}>
                <a href={c.href} style={{ textDecoration: 'none', color: 'inherit' }}>{c.done ? '✓' : '○'} {c.label}</a>
              </li>
            ))}
          </ul>
          <span className="faint">Tap an item to go to it. When everything is ticked, send your space for review at the bottom of this page.</span>
        </section>
      )}

      {closed && <div className="alert alert-info">This space is closed. Its details are kept for your records and can&apos;t be changed.</div>}
      <fieldset disabled={closed} className="plain-fieldset stack frozen-able">
      <form id="details" action={updateOwnerStudioAction} className="card stack">
        <h2>Details</h2>
        {hidden}
        <StudioDetailsFields space={space} areas={areas} />
        <div><button className="btn" type="submit">Save details</button></div>
      </form>

      <PropertyVerificationCard spaceId={space.id} v={space.propertyVerification} />

      <form id="hours" action={saveOwnerHoursAction} className="card stack">
        <h2>Opening hours</h2>
        <p className="faint" style={{ margin: 0 }}>India time. Choose “Closed” for days the space is shut. For one-off closures, block the time in the calendar.</p>
        {hidden}
        <HoursFields hours={space.openingHours} />
        <div><button className="btn" type="submit">Save hours</button></div>
      </form>

      <form id="rates" action={saveOwnerRatesAction} className="card stack">
        <h2>Your expected rates</h2>
        <p className="faint" style={{ margin: 0 }}>
          What you want to <strong>earn</strong> for each slot, before Elite Spaces&apos; commission, and the biggest discount you accept
          so we can run offers. Only you and our team see this; customers never do. Elite Spaces sets the final customer price.
        </p>
        {hidden}
        <OwnerRatesFields rates={space.ownerRates} spaceType={space.spaceType} pricingTermsAccepted={space.pricingTermsAccepted} />
        <div><button className="btn" type="submit">Save rates</button></div>
      </form>

      <section id="photos" className="card stack">
        <h2>Photos</h2>
        <StudioPhotoManager
          spaceId={space.id}
          photos={space.photos}
          uploadUrl={`/owner/studios/${space.id}/photos`}
          orderAction={orderOwnerPhotosAction}
          deleteAction={deleteOwnerPhotoAction}
        />
      </section>

      <div className="two-col">
        <form id="equipment" action={saveOwnerEquipmentAction} className="card stack">
          <h2>Equipment</h2>
          <p className="faint" style={{ margin: 0 }}>Tap what the space has, or add your own. Use − and + for quantities.</p>
          {hidden}
          <ListEditor kind="equipment" initial={space.equipment.map((e) => ({ name: e.name, quantity: e.quantity }))} spaceType={space.spaceType} max={MAX_EQUIPMENT_ITEMS} />
          <div><button className="btn" type="submit">Save equipment</button></div>
        </form>
        <form id="rules" action={saveOwnerRulesAction} className="card stack">
          <h2>House rules</h2>
          <p className="faint" style={{ margin: 0 }}>Tap common rules, or add your own.</p>
          {hidden}
          <ListEditor kind="rules" initial={space.rules.map((r) => ({ name: r, quantity: 1 }))} max={MAX_SPACE_RULES} />
          <div><button className="btn" type="submit">Save rules</button></div>
        </form>
      </div>

      </fieldset>

      {/* ---------------------------------------------------------- status */}
      <section id="submit" className="card stack">
        <h2 className="card-title">
          {({ draft: 'Send for review', pending_review: 'In review', verified: 'Live', suspended: 'Suspended', closing: 'Closing', closed: 'Closed' } as Record<string, string>)[space.status] ?? space.status}
        </h2>
        {space.status === 'draft' && (
          <form action={submitOwnerStudioAction} className="stack" style={{ gap: 10 }}>
            {hidden}
            <div className="field">
              <label htmlFor="submit-note">Note for our team <span className="faint">(optional)</span></label>
              <textarea id="submit-note" name="note" rows={3} maxLength={REVIEW_NOTE_MAX} placeholder={fixes ? 'e.g. New, brighter photos uploaded and the address is fixed.' : 'Anything our team should know, e.g. parking details or when the space is newly renovated.'} />
            </div>
            {space.propertyVerification.editable && (
              <label className="check">
                <input type="checkbox" name="declaration" value="yes" required /> I agree that all the provided verification documents are correct, genuine and belong to me and this property. They are sent with this space and locked after sending. <span className="req">*</span>
              </label>
            )}
            <div className="row">
              <button className="btn btn-gradient" type="submit" disabled={!ready}>{fixes ? 'Send for review again' : 'Send for review'}</button>
              <span className="faint">{ready ? 'Our team checks new spaces within 2 working days.' : 'Complete the checklist first.'}</span>
            </div>
          </form>
        )}
        {space.status === 'pending_review' && <p className="muted" style={{ margin: 0 }}>Thanks! Our team is checking your space. You can still edit it.</p>}
        {space.status === 'verified' && <p className="muted" style={{ margin: 0 }}>Customers can find and book this space. Changes show on the live page straight away.</p>}
        {space.status === 'suspended' && <p className="muted" style={{ margin: 0 }}>This space is hidden from search. Please contact us in Help &amp; support.</p>}
        {space.status === 'closing' && <p className="muted" style={{ margin: 0 }}>Hidden from search and taking no new bookings. See <a href="#closing">Close this space</a> below.</p>}
        {space.status === 'closed' && <p className="muted" style={{ margin: 0 }}>This space is closed for good. Past bookings, payouts and reviews stay in your dashboard.</p>}
      </section>

      <section id="closing" className="card stack danger-card">
        {space.status === 'draft' ? (
          <>
            <h2>Delete this draft</h2>
            <p className="faint" style={{ margin: 0 }}>This space was never live, so you can delete it with its photos. This cannot be undone.</p>
            <form action={deleteOwnerSpaceAction} className="stack" style={{ gap: 10 }}>
              {hidden}
              <label className="check"><input type="checkbox" name="confirm" value="yes" required /> Yes, delete “{space.name}” for good</label>
              <div><button className="btn btn-danger" type="submit">Delete space</button></div>
            </form>
          </>
        ) : space.status === 'closing' || space.status === 'closed' ? (
          <>
            <h2>{space.status === 'closed' ? 'Space closed' : 'Closing this space'}</h2>
            {space.closeRequest && (
              <p className="muted" style={{ margin: 0 }}>
                Reason: <strong>{CLOSE_REASON_LABELS[space.closeRequest.reason]}</strong>
                {space.closeRequest.note && <> · “{space.closeRequest.note}”</>} · asked {istDateTime(space.closeRequest.requestedAt)}
              </p>
            )}
            {space.status === 'closing' && !space.closeRequest?.approvedAt && (
              <>
                <p className="muted" style={{ margin: 0 }}>Waiting for our team to confirm. The space is hidden from search and takes no new bookings.</p>
                <form action={cancelCloseOwnerSpaceAction}>
                  {hidden}
                  <button className="btn btn-ghost" type="submit">Cancel closure request</button>
                </form>
              </>
            )}
            {space.status === 'closing' && space.closeRequest?.approvedAt && (
              <p className="muted" style={{ margin: 0 }}>
                Approved. {space.upcomingBookings > 0
                  ? `Your ${space.upcomingBookings} upcoming booking${space.upcomingBookings === 1 ? '' : 's'} still go${space.upcomingBookings === 1 ? 'es' : ''} ahead; the space closes for good after the last one.`
                  : 'It closes for good within a few minutes.'}
              </p>
            )}
          </>
        ) : (
          <>
            <h2>Close this space</h2>
            <p className="faint" style={{ margin: 0 }}>
              Sold the space or no longer renting it out? It is hidden from search and takes no new bookings straight away.
              {space.upcomingBookings > 0 ? ` Your ${space.upcomingBookings} upcoming booking${space.upcomingBookings === 1 ? '' : 's'} still go${space.upcomingBookings === 1 ? 'es' : ''} ahead` : ' Bookings already made still go ahead'}; it closes for good after the last one, once our team confirms.
              Past bookings, payouts and reviews stay in your dashboard.
            </p>
            <form action={closeOwnerSpaceAction} className="stack" style={{ gap: 10 }}>
              {hidden}
              <fieldset className="plain-fieldset stack" style={{ gap: 6 }}>
                <legend className="hours-quick-label">Why are you closing it?</legend>
                {CLOSE_REASONS.map((r, i) => (
                  <label key={r} className="check"><input type="radio" name="reason" value={r} required defaultChecked={i === 0} /> {CLOSE_REASON_LABELS[r]}</label>
                ))}
              </fieldset>
              <div className="field">
                <label htmlFor="close-note">Note for our team <span className="faint">(optional)</span></label>
                <textarea id="close-note" name="note" rows={2} maxLength={500} placeholder="e.g. Sold on 31 Dec; the new owner may contact you." />
              </div>
              <label className="check"><input type="checkbox" name="confirm" value="yes" required /> I understand the space stops taking new bookings now</label>
              <div><button className="btn btn-danger" type="submit">Close this space</button></div>
            </form>
          </>
        )}
      </section>

      <section id="review-history" className="card stack">
        <h2>Messages with our team</h2>
        <p className="faint" style={{ margin: 0 }}>Every review step and note about this space. Questions about bookings or payments? Use Help &amp; support.</p>
        <ReviewTimeline entries={space.reviewHistory} viewer="owner" />
        {!closed && <form action={addOwnerSpaceNoteAction} className="stack" style={{ gap: 8 }}>
          {hidden}
          <label htmlFor="owner-note" className="sr-only">Write to our team</label>
          <textarea id="owner-note" name="note" rows={2} required minLength={1} maxLength={REVIEW_NOTE_MAX} placeholder="Write to our team, e.g. reply to a requested change" />
          <div><button className="btn btn-ghost" type="submit">Send note</button></div>
        </form>}
      </section>
    </div>
  );
}
