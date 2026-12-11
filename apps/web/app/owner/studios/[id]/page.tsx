import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Locality, OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { HoursFields } from '@/components/admin/HoursFields';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';
import {
  saveOwnerEquipmentAction,
  saveOwnerHoursAction,
  saveOwnerPhotosAction,
  saveOwnerRulesAction,
  submitOwnerStudioAction,
  updateOwnerStudioAction,
} from '@/lib/owner-actions';

export const metadata = { title: 'Studio' };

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
  ];
  const ready = checklist.every((c) => c.done);
  const hidden = <input type="hidden" name="id" value={space.id} />;

  return (
    <div className="stack">
      <Link href="/owner/studios" className="back">← My studios</Link>
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="admin-title">{space.name}</h1>
            <SpaceStatusBadge status={space.status} />
          </div>
          <p className="page-sub">📍 {space.locality}, {space.city}</p>
        </div>
        <div className="page-actions">
          <Link href={`/owner/calendar?space=${space.id}`} className="btn btn-ghost btn-small">🗓️ Calendar</Link>
          {space.status === 'verified' && <Link href={`/spaces/${space.slug}`} className="btn btn-ghost btn-small" target="_blank">View live page ↗</Link>}
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      {space.reviewNote && space.status === 'draft' && <div className="alert alert-warn">✏️ Our team asks you to fix: {space.reviewNote}</div>}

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
          <form action={submitOwnerStudioAction} className="row">
            {hidden}
            <button className="btn btn-gradient" type="submit" disabled={!ready}>Send for review</button>
            <span className="faint">{ready ? 'Our team checks new studios within 2 working days.' : 'Complete the checklist first.'}</span>
          </form>
        )}
        {space.status === 'pending_review' && <p className="muted" style={{ margin: 0 }}>Thanks! Our team is checking your studio. You can still edit it.</p>}
        {space.status === 'verified' && <p className="muted" style={{ margin: 0 }}>Customers can find and book this studio. Changes show on the live page straight away.</p>}
        {space.status === 'suspended' && <p className="muted" style={{ margin: 0 }}>This studio is hidden from search. Please contact us in Help &amp; support.</p>}
      </section>

      <form id="details" action={updateOwnerStudioAction} className="card stack">
        <h2>Details</h2>
        {hidden}
        <StudioDetailsFields space={space} areas={areas} showPrice={false} />
        <div><button className="btn" type="submit">Save details</button></div>
      </form>

      <form id="hours" action={saveOwnerHoursAction} className="card stack">
        <h2>Opening hours</h2>
        <p className="faint" style={{ margin: 0 }}>India time. Choose “Closed” for days the studio is shut. For one-off closures, block the time in the calendar.</p>
        {hidden}
        <HoursFields hours={space.openingHours} />
        <div><button className="btn" type="submit">Save hours</button></div>
      </form>

      <form id="photos" action={saveOwnerPhotosAction} className="card stack">
        <h2>Photos</h2>
        <p className="faint" style={{ margin: 0 }}>One photo link per line (must start with https://). The first photo is the cover. Up to 10.</p>
        {space.photos.length > 0 && (
          <div className="photo-strip">
            {space.photos.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={p.url} alt={`Photo ${i + 1}`} loading="lazy" />
            ))}
          </div>
        )}
        {hidden}
        <textarea name="photos" rows={4} defaultValue={space.photos.map((p) => p.url).join('\n')} placeholder="https://example.com/studio-front.jpg" />
        <div><button className="btn" type="submit">Save photos</button></div>
      </form>

      <div className="two-col">
        <form id="equipment" action={saveOwnerEquipmentAction} className="card stack">
          <h2>Equipment</h2>
          <p className="faint" style={{ margin: 0 }}>One item per line. Add “x 2” for a quantity, e.g. “Speaker x 2”.</p>
          {hidden}
          <textarea name="equipment" rows={6} defaultValue={space.equipment.map((e) => (e.quantity > 1 ? `${e.name} x ${e.quantity}` : e.name)).join('\n')} />
          <div><button className="btn" type="submit">Save equipment</button></div>
        </form>
        <form id="rules" action={saveOwnerRulesAction} className="card stack">
          <h2>House rules</h2>
          <p className="faint" style={{ margin: 0 }}>One rule per line, e.g. “No outside shoes on the floor”.</p>
          {hidden}
          <textarea name="rules" rows={6} defaultValue={space.rules.join('\n')} />
          <div><button className="btn" type="submit">Save rules</button></div>
        </form>
      </div>
    </div>
  );
}
