import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminLocality, AdminSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { HoursFields } from '@/components/admin/HoursFields';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import {
  saveEquipmentAction,
  saveHoursAction,
  savePhotosAction,
  saveRulesAction,
  studioStatusAction,
  updateStudioAction,
} from '@/lib/admin-actions';
import { api, ApiError } from '@/lib/api';
import { has, requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Studio' };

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
      <Link href="/admin/studios" className="faint">← All studios</Link>
      <div className="row">
        <h1 className="admin-title">{space.name}</h1>
        <SpaceStatusBadge status={space.status} />
        <div className="spacer" />
        {space.status === 'verified' && <Link href={`/spaces/${space.slug}`} className="btn btn-ghost btn-small" target="_blank">View live page ↗</Link>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        📍 {space.locality}, {space.city} · Owner: {space.owner.name ?? 'No name'} · {space.owner.phone}
      </p>
      <Flash {...flash} />
      {space.reviewNote && <div className="alert alert-warn">Note to owner: {space.reviewNote}</div>}

      {/* ---------------------------------------------------------- status */}
      <section className="card stack">
        <h2 style={{ margin: 0 }}>Status</h2>
        <ul className="checklist">
          {checklist.map((c) => (
            <li key={c.label} className={c.done ? 'done' : ''}>{c.done ? '✓' : '○'} {c.label}</li>
          ))}
        </ul>
        <div className="row">
          {canManage && (space.status === 'draft' || space.status === 'pending_review') && (
            <form action={studioStatusAction}>
              {hidden}
              <input type="hidden" name="action" value="publish" />
              <button className="btn" type="submit" disabled={!ready} title={ready ? undefined : 'Complete the checklist first'}>Publish now</button>
            </form>
          )}
          {canReview && space.status === 'pending_review' && (
            <form action={studioStatusAction}>
              {hidden}
              <input type="hidden" name="action" value="verify" />
              <button className="btn" type="submit">Approve</button>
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
        {canReview && space.status === 'pending_review' && (
          <form action={studioStatusAction} className="row">
            {hidden}
            <input type="hidden" name="action" value="reject" />
            <input name="reason" required minLength={3} maxLength={500} placeholder="What should the owner fix?" style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-danger" type="submit">Send back to owner</button>
          </form>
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

      <fieldset disabled={!canManage} className="plain-fieldset stack">
        {!canManage && <div className="alert alert-warn">You can view this studio but not edit it.</div>}

        {/* ---------------------------------------------------------- details */}
        <form action={updateStudioAction} className="card stack">
          <h2 style={{ margin: 0 }}>Details</h2>
          {hidden}
          <StudioDetailsFields space={space} areas={areas} />
          <div><button className="btn" type="submit">Save details</button></div>
        </form>

        {/* ---------------------------------------------------------- hours */}
        <form action={saveHoursAction} className="card stack">
          <h2 style={{ margin: 0 }}>Opening hours</h2>
          <p className="faint" style={{ margin: 0 }}>India time. Choose “Closed” for days the studio is shut.</p>
          {hidden}
          <HoursFields hours={space.openingHours} />
          <div><button className="btn" type="submit">Save hours</button></div>
        </form>

        {/* ---------------------------------------------------------- photos */}
        <form action={savePhotosAction} className="card stack">
          <h2 style={{ margin: 0 }}>Photos</h2>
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
          {/* ---------------------------------------------------------- equipment */}
          <form action={saveEquipmentAction} className="card stack">
            <h2 style={{ margin: 0 }}>Equipment</h2>
            <p className="faint" style={{ margin: 0 }}>One item per line. Add “x 2” for a quantity, e.g. “Speaker x 2”.</p>
            {hidden}
            <textarea name="equipment" rows={6} defaultValue={space.equipment.map((e) => (e.quantity > 1 ? `${e.name} x ${e.quantity}` : e.name)).join('\n')} />
            <div><button className="btn" type="submit">Save equipment</button></div>
          </form>

          {/* ---------------------------------------------------------- rules */}
          <form action={saveRulesAction} className="card stack">
            <h2 style={{ margin: 0 }}>House rules</h2>
            <p className="faint" style={{ margin: 0 }}>One rule per line, e.g. “No outside shoes on the floor”.</p>
            {hidden}
            <textarea name="rules" rows={6} defaultValue={space.rules.join('\n')} />
            <div><button className="btn" type="submit">Save rules</button></div>
          </form>
        </div>
      </fieldset>
    </div>
  );
}
