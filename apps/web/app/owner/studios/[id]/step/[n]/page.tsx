// The owner's space form, one step at a time (drafts only): Details → Opening hours → Expected rates → Photos →
// Equipment & rules → Documents → Review & send. "Save & next" saves the step and opens the next one, so nothing is
// lost if the owner stops halfway. After sending, the space page (read-only) takes over.
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  MAX_EQUIPMENT_ITEMS,
  MAX_SPACE_RULES,
  REVIEW_NOTE_MAX,
  SEND_BACK_REASON_LABELS,
  SEND_BACK_REASON_SECTIONS,
  type OwnerSpace,
} from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { HoursFields } from '@/components/admin/HoursFields';
import { ListEditor } from '@/components/admin/ListEditor';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { BackButton } from '@/components/BackButton';
import { DeleteDraftCard } from '@/components/owner/DeleteDraftCard';
import { OwnerRatesFields } from '@/components/owner/OwnerRatesFields';
import { PropertyVerificationCard } from '@/components/owner/PropertyVerificationCard';
import { SpaceStepBar } from '@/components/owner/SpaceStepBar';
import { openSendBack, ReviewTimeline } from '@/components/ReviewTimeline';
import { StudioPhotoManager } from '@/components/StudioPhotoManager';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';
import {
  addOwnerSpaceNoteAction,
  deleteOwnerPhotoAction,
  orderOwnerPhotosAction,
  saveOwnerEquipmentRulesAction,
  saveOwnerHoursAction,
  saveOwnerRatesAction,
  submitOwnerStudioAction,
  updateOwnerStudioAction,
} from '@/lib/owner-actions';
import { LAST_STEP, SECTION_STEP, SPACE_STEPS, stepPath } from '@/lib/spaceSteps';

export const metadata = { title: 'Space' };

export default async function SpaceStepPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; n: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id, n } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^[1-7]$/.test(n)) notFound();
  await requireOwnerPage(`/owner/studios/${id}/step/${n}`);
  const sp = await searchParams;
  let space: OwnerSpace;
  try {
    space = await api<OwnerSpace>(`/api/owner/spaces/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  // Only drafts are filled in step by step; sent, live and closed spaces use the (read-only) space page.
  if (space.status !== 'draft') redirect(`/owner/studios/${space.id}`);

  const step = Number(n);
  const here = stepPath(space.id, step);
  const next = step < LAST_STEP ? stepPath(space.id, step + 1) : null;
  const prev = step > 1 ? stepPath(space.id, step - 1) : null;
  const hidden = (
    <>
      <input type="hidden" name="id" value={space.id} />
      <input type="hidden" name="back" value={here} />
      {next && <input type="hidden" name="next" value={next} />}
    </>
  );
  const fixes = openSendBack(space.reviewHistory);
  const backLink = prev ? <Link href={prev} className="btn btn-ghost">Back</Link> : <span />;
  const saveNext = (label = 'Save & next') => (
    <div className="step-nav">
      {backLink}
      <button className="btn btn-gradient" type="submit">{label}</button>
    </div>
  );

  let body: React.ReactNode = null;
  if (step === 1) {
    body = (
      <form action={updateOwnerStudioAction} className="card stack">
        <h2>Details</h2>
        {hidden}
        <StudioDetailsFields space={space} />
        {saveNext()}
      </form>
    );
  } else if (step === 2) {
    body = (
      <form action={saveOwnerHoursAction} className="card stack">
        <h2>Opening hours</h2>
        <p className="faint" style={{ margin: 0 }}>India time. Choose “Closed” for days the space is shut. For one-off closures, block the time in the calendar later.</p>
        {hidden}
        <HoursFields hours={space.openingHours} />
        {saveNext()}
      </form>
    );
  } else if (step === 3) {
    body = (
      <form action={saveOwnerRatesAction} className="card stack">
        <h2>Your expected rates</h2>
        <p className="faint" style={{ margin: 0 }}>
          What you want to <strong>earn</strong> for each slot, before Elite Spaces&apos; commission, and the biggest discount you accept so we can
          run offers. Only you and our team see this; customers never do. Elite Spaces sets the final customer price.
        </p>
        {hidden}
        <OwnerRatesFields rates={space.ownerRates} spaceType={space.spaceType} pricingTermsAccepted={space.pricingTermsAccepted} />
        {saveNext()}
      </form>
    );
  } else if (step === 4) {
    body = (
      <section className="card stack">
        <h2>Photos</h2>
        <p className="faint" style={{ margin: 0 }}>Add at least one. The first photo is the cover customers see in search.</p>
        <StudioPhotoManager
          spaceId={space.id}
          photos={space.photos}
          uploadUrl={`/owner/studios/${space.id}/photos?back=${encodeURIComponent(here)}`}
          orderAction={orderOwnerPhotosAction}
          deleteAction={deleteOwnerPhotoAction}
          back={here}
        />
        <div className="step-nav">
          {backLink}
          <Link href={next!} className="btn btn-gradient">Next</Link>
        </div>
      </section>
    );
  } else if (step === 5) {
    body = (
      <form action={saveOwnerEquipmentRulesAction} className="card stack">
        <h2>Equipment &amp; house rules <span className="faint" style={{ fontSize: '0.9rem', fontWeight: 500 }}>(optional)</span></h2>
        {hidden}
        <h3 style={{ margin: 0 }}>Equipment</h3>
        <p className="faint" style={{ margin: 0 }}>Tap what the space has, or add your own. Use − and + for quantities.</p>
        <ListEditor kind="equipment" initial={space.equipment.map((e) => ({ name: e.name, quantity: e.quantity }))} spaceType={space.spaceType} max={MAX_EQUIPMENT_ITEMS} />
        <h3 style={{ margin: 0 }}>House rules</h3>
        <p className="faint" style={{ margin: 0 }}>Tap common rules, or add your own.</p>
        <ListEditor kind="rules" initial={space.rules.map((r) => ({ name: r, quantity: 1 }))} max={MAX_SPACE_RULES} />
        {saveNext()}
      </form>
    );
  } else if (step === 6) {
    body = (
      <div className="stack">
        <PropertyVerificationCard spaceId={space.id} v={space.propertyVerification} uploadUrl={`/owner/studios/${space.id}/verification?back=${encodeURIComponent(here)}`} />
        <div className="step-nav">
          {backLink}
          <Link href={next!} className="btn btn-gradient">Next</Link>
        </div>
      </div>
    );
  } else {
    const missing = SPACE_STEPS.filter((st) => st.n < LAST_STEP && !st.done(space));
    const ready = missing.length === 0;
    body = (
      <>
        <section className="card stack">
          <h2>Review</h2>
          <ul className="checklist">
            {SPACE_STEPS.filter((st) => st.n < LAST_STEP).map((st) => (
              <li key={st.n} className={st.done(space) ? 'done' : ''}>
                <Link href={stepPath(space.id, st.n)} style={{ textDecoration: 'none', color: 'inherit' }}>
                  {st.done(space) ? '✓' : '○'} {st.label}{st.optional ? ' (optional)' : ''}{!st.done(space) ? ': missing, tap to finish' : ''}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <form action={submitOwnerStudioAction} className="card stack">
          <h2>Send for review</h2>
          <input type="hidden" name="id" value={space.id} />
          <input type="hidden" name="back" value={here} />
          <div className="field">
            <label htmlFor="submit-note">Note for our team <span className="faint">(optional)</span></label>
            <textarea id="submit-note" name="note" rows={3} maxLength={REVIEW_NOTE_MAX} placeholder={fixes ? 'e.g. New, brighter photos uploaded and the address is fixed.' : 'Anything our team should know, e.g. parking details or when the space is newly renovated.'} />
          </div>
          {space.propertyVerification.editable && (
            <label className="check">
              <input type="checkbox" name="declaration" value="yes" required /> I agree that all the provided verification documents and detail about space are correct, genuine and belong to me and this property. They are sent with this space and locked after sending. <span className="req">*</span>
            </label>
          )}
          <div className="step-nav">
            {backLink}
            <button className="btn btn-gradient" type="submit" disabled={!ready}>{fixes ? 'Send for review again' : 'Send for review'}</button>
          </div>
          <span className="faint">{ready ? 'Our team checks new spaces within 2 working days. After sending, the space is locked; write to our team for changes.' : 'Finish the missing steps above first.'}</span>
        </form>
        <section id="review-history" className="card stack">
          <h2>Messages with our team</h2>
          <ReviewTimeline entries={space.reviewHistory} viewer="owner" />
          <form action={addOwnerSpaceNoteAction} className="stack" style={{ gap: 8 }}>
            <input type="hidden" name="id" value={space.id} />
            <input type="hidden" name="back" value={here} />
            <label htmlFor="owner-note" className="sr-only">Write to our team</label>
            <textarea id="owner-note" name="note" rows={2} required minLength={1} maxLength={REVIEW_NOTE_MAX} placeholder="Write to our team, e.g. reply to a requested change" />
            <div><button className="btn btn-ghost" type="submit">Send note</button></div>
          </form>
        </section>
        <DeleteDraftCard spaceId={space.id} name={space.name} />
      </>
    );
  }

  return (
    <div className="stack">
      <BackButton href="/owner/studios" label="Back to my spaces" />
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="admin-title">{space.name}</h1>
            <SpaceStatusBadge status={space.status} />
          </div>
          <p className="page-sub">{space.locality}, {space.city} · saved as a draft; nothing is public yet.</p>
        </div>
      </div>
      <SpaceStepBar space={space} current={step} />
      <Flash ok={sp.ok} error={sp.error} />
      {fixes && (
        <div className="fix-box">
          <strong>Our team asked for a few changes</strong>
          {fixes.reasons.length > 0 && (
            <ul>
              {fixes.reasons.map((r) => (
                <li key={r}>
                  <Link href={stepPath(space.id, SECTION_STEP[SEND_BACK_REASON_SECTIONS[r]] ?? 1)}>{SEND_BACK_REASON_LABELS[r]}</Link>
                </li>
              ))}
            </ul>
          )}
          {fixes.text && <p>“{fixes.text}”</p>}
          <span className="faint">Make the changes, then send it for review again in the last step.</span>
        </div>
      )}
      {body}
    </div>
  );
}
