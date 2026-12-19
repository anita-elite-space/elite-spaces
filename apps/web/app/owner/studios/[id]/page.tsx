import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { firstUnfinished, stepPath } from '@/lib/spaceSteps';
import type { OwnerSpace } from '@elite/shared';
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
  addOwnerSpaceNoteAction,
  updateOwnerStudioAction,
} from '@/lib/owner-actions';
import { BackButton } from '@/components/BackButton';
import { ListEditor } from '@/components/admin/ListEditor';
import { MAX_EQUIPMENT_ITEMS, MAX_SPACE_RULES } from '@elite/shared';
import { OwnerRatesFields } from '@/components/owner/OwnerRatesFields';
import { ReviewTimeline } from '@/components/ReviewTimeline';
import { REVIEW_NOTE_MAX } from '@elite/shared';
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
  // Drafts are filled in step by step; keep any message (?ok / ?error) when sending them there.
  if (space.status === 'draft') {
    const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === 'string') as [string, string][]).toString();
    redirect(`${stepPath(space.id, firstUnfinished(space))}${q ? `?${q}` : ''}`);
  }

  const hidden = <input type="hidden" name="id" value={space.id} />;
  // A closed space is frozen: everything stays visible for the owner's records, but nothing can be changed.
  const closed = space.status === 'closed';
  // This page shows sent, live and closed spaces (drafts use the step form): owners cannot change the listing here.
  const locked = true;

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

      {closed && (
        <div className="alert alert-info">
          This space is closed. Its details are kept for your records and can&apos;t be changed.{' '}
          <Link href={`/owner/close/${space.id}/statement`}>View closing statement</Link>
        </div>
      )}
      {locked && !closed && (
        <div className="alert alert-info">
          {space.status === 'pending_review' || space.status === 'bg_approved' ? 'Sent for review' : 'Your space is live'}: you can&apos;t change it here now.
          Need a change? <a href="#review-history">Write to our team</a> and we will update it for you.
        </div>
      )}
      <fieldset disabled={locked} className="plain-fieldset stack frozen-able">
      <form id="details" action={updateOwnerStudioAction} className="card stack">
        <h2>Details</h2>
        {hidden}
        <StudioDetailsFields space={space} />
        <div><button className="btn" type="submit">Save details</button></div>
      </form>

      </fieldset>

      {/* Verification has its own rules: live spaces may still need to send documents (or resend ones sent back). */}
      <fieldset disabled={closed} className="plain-fieldset stack">
        <PropertyVerificationCard spaceId={space.id} v={space.propertyVerification} />
      </fieldset>

      <fieldset disabled={locked} className="plain-fieldset stack frozen-able">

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
          {({ draft: 'Send for review', pending_review: 'With our verification team', bg_approved: 'Final approval', verified: 'Live', suspended: 'Suspended', closing: 'Closing', closed: 'Closed' } as Record<string, string>)[space.status] ?? space.status}
        </h2>
        {space.status === 'pending_review' && <p className="muted" style={{ margin: 0 }}>Thanks! Our verification team is checking your documents and every detail, and will plan a site visit. Need a change meanwhile? Write to our team below.</p>}
        {space.status === 'bg_approved' && <p className="muted" style={{ margin: 0 }}>Our verification team checked your space. It is now waiting for final approval, then it goes live.</p>}
        {space.status === 'verified' && <p className="muted" style={{ margin: 0 }}>Customers can find and book this space. Changes show on the live page straight away.</p>}
        {space.status === 'suspended' && <p className="muted" style={{ margin: 0 }}>This space is hidden from search. Please contact us in Help &amp; support.</p>}
        {space.status === 'closing' && <p className="muted" style={{ margin: 0 }}>Hidden from search and taking no new bookings. See <Link href={`/owner/close/${space.id}`}>Close a space</Link>.</p>}
        {space.status === 'closed' && <p className="muted" style={{ margin: 0 }}>This space is closed for good. Past bookings, payouts and reviews stay in your dashboard.</p>}
      </section>

      {space.status !== 'closed' && space.status !== 'closing' ? (
        <p className="faint" style={{ margin: 0 }}>
          Sold the space or stopping? <Link href={`/owner/close/${space.id}`}>Close this space</Link>
        </p>
      ) : null}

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
