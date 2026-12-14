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
  type AdminPropertyVerification,
} from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { Flash } from '@/components/admin/Flash';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { decidePropertyAction } from '@/lib/admin-actions';
import { istDate, istDateTime } from '@/lib/format';
import PhotoInput from '@/components/PhotoInput';

export const metadata = { title: 'Verify owner & property' };

export default async function PropertyReviewPage({ params, searchParams }: { params: Promise<{ spaceId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { spaceId } = await params;
  await requirePagePermission(`/admin/properties/${spaceId}`, 'properties.verify');
  if (!/^\d{1,15}$/.test(spaceId)) notFound();
  const sp = await searchParams;
  let v: AdminPropertyVerification;
  try {
    v = await api<AdminPropertyVerification>(`/api/admin/properties/${spaceId}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const docs = v.files.filter((f) => f.kind !== 'visit_photo');
  const visitPhotos = v.files.filter((f) => f.kind === 'visit_photo');
  const hasVideo = v.files.some((f) => f.kind === 'walkthrough');
  const fileUrl = (id: number) => `/admin/properties/files/${id}`;
  return (
    <div className="stack">
      <BackButton href="/admin/properties" label="Back to property verification" />
      <div className="row">
        <h1 className="admin-title">{v.spaceName}</h1>
        <span className={`badge ${v.status === 'verified' ? 'badge-ok' : v.status === 'submitted' ? 'badge-warn' : v.status === 'changes_requested' ? 'badge-bad' : ''}`}>{v.status.replace('_', ' ')}</span>
        <div className="spacer" />
        <Link href={`/admin/studios/${v.spaceId}`} className="btn btn-ghost btn-small">Open space</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="muted" style={{ margin: 0 }}>
        Address on the listing: <strong>{v.address}</strong>, {v.locality} · Owner: <strong>{v.owner.name ?? 'No name'}</strong> (…{v.owner.phoneLast4})
      </p>
      <div className="alert alert-warn">These documents are private. Every time you open one it is recorded in the audit log. Do not download or share them.</div>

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

      {v.status === 'submitted' && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Decision</h2>
          <form action={decidePropertyAction}>
            <input type="hidden" name="spaceId" value={v.spaceId} />
            <input type="hidden" name="decision" value="verify" />
            <button className="btn" type="submit">Verify owner &amp; property</button>
            <span className="faint" style={{ marginLeft: 10 }}>Needs every checklist item ticked and the site visit date.</span>
          </form>
          <details className="sendback">
            <summary className="btn btn-danger btn-small">Ask for different documents…</summary>
            <form action={decidePropertyAction} className="stack sendback-form">
              <input type="hidden" name="spaceId" value={v.spaceId} />
              <input type="hidden" name="decision" value="send_back" />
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
