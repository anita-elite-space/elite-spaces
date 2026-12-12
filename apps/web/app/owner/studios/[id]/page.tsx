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
    { done: space.openingHours.length > 0, label: 'Opening hours', href: '#hours' },
    { done: space.photos.length > 0, label: 'At least one photo', href: '#photos' },
    { done: REQUIRED_PRICE_SLOTS.every((s) => space.ownerRates.some((r) => r.slot === s)), label: 'Expected rates', href: '#rates' },
  ];
  const ready = checklist.every((c) => c.done);
  const fixes = openSendBack(space.reviewHistory);
  const hidden = <input type="hidden" name="id" value={space.id} />;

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

      {/* ---------------------------------------------------------- status */}
      <section className="card stack">
        <h2 className="card-title">
          {space.status === 'draft' ? 'Get ready for review' : space.status === 'pending_review' ? 'In review' : space.status === 'verified' ? 'Live' : 'Suspended'}
        </h2>
        <ul className="checklist">
          {checklist.map((c) => (
            <li key={c.label} className={c.done ? 'done' : ''}>
              <a href={c.href} style={{ textDecoration: 'none', color: 'inherit' }}>{c.done ? '✓' : '○'} {c.label}</a>
            </li>
          ))}
        </ul>
        {space.status === 'draft' && (
          <form action={submitOwnerStudioAction} className="stack" style={{ gap: 10 }}>
            {hidden}
            <div className="field">
              <label htmlFor="submit-note">Note for our team <span className="faint">(optional)</span></label>
              <textarea id="submit-note" name="note" rows={3} maxLength={REVIEW_NOTE_MAX} placeholder={fixes ? 'e.g. New, brighter photos uploaded and the address is fixed.' : 'Anything our team should know, e.g. parking details or when the space is newly renovated.'} />
            </div>
            <div className="row">
              <button className="btn btn-gradient" type="submit" disabled={!ready}>{fixes ? 'Send for review again' : 'Send for review'}</button>
              <span className="faint">{ready ? 'Our team checks new spaces within 2 working days.' : 'Complete the checklist first.'}</span>
            </div>
          </form>
        )}
        {space.status === 'pending_review' && <p className="muted" style={{ margin: 0 }}>Thanks! Our team is checking your space. You can still edit it.</p>}
        {space.status === 'verified' && <p className="muted" style={{ margin: 0 }}>Customers can find and book this space. Changes show on the live page straight away.</p>}
        {space.status === 'suspended' && <p className="muted" style={{ margin: 0 }}>This space is hidden from search. Please contact us in Help &amp; support.</p>}
      </section>

      <form id="details" action={updateOwnerStudioAction} className="card stack">
        <h2>Details</h2>
        {hidden}
        <StudioDetailsFields space={space} areas={areas} showPrice={false} />
        <div><button className="btn" type="submit">Save details</button></div>
      </form>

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
        <OwnerRatesFields rates={space.ownerRates} spaceType={space.spaceType} />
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
      <section id="review-history" className="card stack">
        <h2>Messages with our team</h2>
        <p className="faint" style={{ margin: 0 }}>Every review step and note about this space. Questions about bookings or payments? Use Help &amp; support.</p>
        <ReviewTimeline entries={space.reviewHistory} viewer="owner" />
        <form action={addOwnerSpaceNoteAction} className="stack" style={{ gap: 8 }}>
          {hidden}
          <label htmlFor="owner-note" className="sr-only">Write to our team</label>
          <textarea id="owner-note" name="note" rows={2} required minLength={1} maxLength={REVIEW_NOTE_MAX} placeholder="Write to our team, e.g. reply to a requested change" />
          <div><button className="btn btn-ghost" type="submit">Send note</button></div>
        </form>
      </section>
    </div>
  );
}
