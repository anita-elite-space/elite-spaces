import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  OWNERSHIP_LABELS,
  PROPERTY_CHECKLIST,
  PROPERTY_CHECKLIST_LABELS,
  PROPERTY_DOC_LABELS,
  PROPERTY_ID_TYPE_LABELS,
  PROPERTY_REASONS,
  PROPERTY_REASON_LABELS,
  SEND_BACK_REASONS,
  SEND_BACK_REASON_LABELS,
  type AdminPropertyVerification,
  type AdminSpace,
} from '@elite/shared';
import { SpaceDetailsReadOnly } from '@/components/admin/SpaceDetailsReadOnly';
import { BackButton } from '@/components/BackButton';
import { Flash } from '@/components/admin/Flash';
import { api, ApiError } from '@/lib/api';
import { has, requirePagePermission } from '@/lib/admin';
import { decidePropertyAction } from '@/lib/admin-actions';
import { istDate, istDateTime } from '@/lib/format';
import PhotoInput from '@/components/PhotoInput';

export const metadata = { title: 'BG verification' };

export default async function PropertyReviewPage({ params, searchParams }: { params: Promise<{ spaceId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { spaceId } = await params;
  const perms = await requirePagePermission(`/admin/properties/${spaceId}`, 'properties.verify');
  if (!/^\d{1,15}$/.test(spaceId)) notFound();
  const sp = await searchParams;
  let v: AdminPropertyVerification;
  let space: AdminSpace;
  try {
    [v, space] = await Promise.all([
      api<AdminPropertyVerification>(`/api/admin/properties/${spaceId}`),
      api<AdminSpace>(`/api/admin/spaces/${spaceId}`),
    ]);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const docs = v.files.filter((f) => f.kind !== 'visit_photo');
  const visitPhotos = v.files.filter((f) => f.kind === 'visit_photo');
  const hasVideo = v.files.some((f) => f.kind === 'walkthrough');
  const fileUrl = (id: number) => `/admin/properties/files/${id}`;
  // With the BG team: documents AND every detail are checked, then sent for final approval (or back to the owner).
  const withBg = v.spaceStatus === 'pending_review';
  const canDecide = v.status === 'submitted' || (withBg && v.status === 'verified');
  return (
    <div className="stack">
      <BackButton href="/admin/properties" label="Back to BG verification" />
      <div className="row">
        <h1 className="admin-title">{v.spaceName}</h1>
        <span className={`badge ${v.status === 'verified' ? 'badge-ok' : v.status === 'submitted' ? 'badge-warn' : v.status === 'changes_requested' ? 'badge-bad' : ''}`}>{v.status.replace('_', ' ')}</span>
        <div className="spacer" />
        {has(perms, 'studios.manage', 'studios.review') && <Link href={`/admin/studios/${v.spaceId}`} className="btn btn-ghost btn-small">Open space</Link>}
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="muted" style={{ margin: 0 }}>
        Address on the listing: <strong>{v.address}</strong>, {v.locality} · Owner: <strong>{v.owner.name ?? 'No name'}</strong> (…{v.owner.phoneLast4})
      </p>
      <div className="alert alert-warn">These documents are private. Every time you open one it is recorded in the audit log. Do not download or share them.</div>

      {withBg && <div className="alert alert-info">With the BG team: check the documents, the site visit and every detail below. You can&apos;t change anything; send it back to the owner if something is needed.</div>}
      {v.spaceStatus === 'bg_approved' && <div className="alert alert-info">Sent for final approval{space.bgVerified ? ` by ${space.bgVerified.byName ?? 'the BG team'} on ${istDateTime(space.bgVerified.at)}` : ''}.</div>}

      <SpaceDetailsReadOnly space={space} />

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Documents from the owner</h2>
        <p style={{ margin: 0 }}>
          ID: <strong>{v.idType ? PROPERTY_ID_TYPE_LABELS[v.idType] : '—'}</strong>, ending <strong>{v.idLast4 ?? '—'}</strong> ·
          {' '}{v.ownership ? OWNERSHIP_LABELS[v.ownership] : 'Ownership not chosen'} · Sent {v.submittedAt ? istDateTime(v.submittedAt) : '—'}
          {v.declaredAt && <> · <strong>Owner declared all documents correct</strong> ({istDateTime(v.declaredAt)})</>}
        </p>
        {docs.length === 0 ? <p className="faint" style={{ margin: 0 }}>No documents yet.</p> : (
          <div className="verif-docs">
            {docs.map((f) => (
              <div key={f.id} className="verif-doc">
                <strong>{PROPERTY_DOC_LABELS[f.kind]}</strong>
                <span className="faint">{istDate(f.uploadedAt)}{f.durationSeconds ? ` · ${f.durationSeconds} s` : ''}</span>
                {f.mimeType.startsWith('video/') ? (
                  <video src={fileUrl(f.id)} controls preload="none" className="verif-preview" />
                ) : f.mimeType.startsWith('image/') ? (
                  <a href={fileUrl(f.id)} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private file streamed by our own site */}
                    <img src={fileUrl(f.id)} alt={PROPERTY_DOC_LABELS[f.kind]} className="verif-preview" loading="lazy" />
                  </a>
                ) : (
                  <a href={fileUrl(f.id)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-small">Open PDF</a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <form id="review" action={`/admin/properties/${v.spaceId}/review`} method="post" encType="multipart/form-data" className="card stack">
        <h2 style={{ margin: 0 }}>Checklist and site visit</h2>
        {!hasVideo && <p className="faint" style={{ margin: 0 }}>No walkthrough video (optional).</p>}
        {PROPERTY_CHECKLIST.filter((c) => hasVideo || c !== 'video_matches_photos').map((c) => (
          <label key={c} className="check"><input type="checkbox" name="checklist" value={c} defaultChecked={v.checklist.includes(c)} /> {PROPERTY_CHECKLIST_LABELS[c]}</label>
        ))}
        <div className="form-grid">
          <div className="field">
            <label htmlFor="visitDate">Site visit date</label>
            <input id="visitDate" name="visitDate" type="date" defaultValue={v.visit.date ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="visitBy">Visited by</label>
            <input id="visitBy" name="visitBy" maxLength={120} defaultValue={v.visit.by ?? ''} placeholder="Name of the team member" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="visitNotes">Visit notes</label>
          <textarea id="visitNotes" name="visitNotes" rows={2} maxLength={1000} defaultValue={v.visit.notes ?? ''} placeholder="e.g. Signboard at the gate, room matches the photos, owner present." />
        </div>
        <div className="field">
          <label htmlFor="photos">Site visit photos (optional)</label>
          <PhotoInput id="photos" name="photos" accept="image/jpeg,image/png,image/webp" multiple />
        </div>
        {visitPhotos.length > 0 && (
          <div className="dispute-photos">
            {visitPhotos.map((f) => (
              <a key={f.id} href={fileUrl(f.id)} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(f.id)} alt="Site visit" loading="lazy" />
              </a>
            ))}
          </div>
        )}
        <div><button className="btn btn-ghost" type="submit">Save checklist and visit</button></div>
      </form>

      {canDecide && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Decision</h2>
          <form action={decidePropertyAction} className="stack" style={{ gap: 8 }}>
            <input type="hidden" name="spaceId" value={v.spaceId} />
            <input type="hidden" name="decision" value="verify" />
            {withBg && (
              <div className="field">
                <label htmlFor="bg-note">Note for the final approver <span className="faint">(optional)</span></label>
                <textarea id="bg-note" name="note" rows={2} maxLength={1000} placeholder="e.g. Site visit done on 14 Dec; everything matches the listing." />
              </div>
            )}
            <div className="row">
              <button className="btn" type="submit">{withBg ? 'Send for final approval' : 'Verify owner & property'}</button>
              <span className="faint">
                {v.status === 'submitted' ? 'Needs every checklist item ticked and the site visit date.' : 'Documents already verified.'}
                {withBg ? ' The space must be complete.' : ''}
              </span>
            </div>
          </form>
          <details className="sendback">
            <summary className="btn btn-danger btn-small">{withBg ? 'Send back to owner…' : 'Ask for different documents…'}</summary>
            <form action={decidePropertyAction} className="stack sendback-form">
              <input type="hidden" name="spaceId" value={v.spaceId} />
              <input type="hidden" name="decision" value="send_back" />
              {withBg && (
                <>
                  <span className="hours-quick-label">Space details to change</span>
                  <div className="sendback-reasons">
                    {SEND_BACK_REASONS.map((r) => (
                      <label key={r} className="check"><input type="checkbox" name="spaceReasons" value={r} /> {SEND_BACK_REASON_LABELS[r]}</label>
                    ))}
                  </div>
                  <span className="hours-quick-label">Documents to change</span>
                </>
              )}
              <div className="sendback-reasons">
                {PROPERTY_REASONS.map((r) => (
                  <label key={r} className="check"><input type="checkbox" name="reasons" value={r} /> {PROPERTY_REASON_LABELS[r]}</label>
                ))}
              </div>
              <div className="field">
                <label htmlFor="pv-note">Note for the owner</label>
                <textarea id="pv-note" name="note" rows={2} maxLength={1000} />
              </div>
              <div><button className="btn btn-danger" type="submit">Send back to owner</button></div>
            </form>
          </details>
        </section>
      )}
      {v.status === 'verified' && <p className="muted">Verified {v.verifiedAt ? istDateTime(v.verifiedAt) : ''}{v.verifiedBy ? ` by ${v.verifiedBy}` : ''}.</p>}
    </div>
  );
}
