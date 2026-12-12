// Owner & property verification on the owner's space page: ID, ownership proof, electricity bill and a walkthrough
// video, then "Send for verification". Our team also visits the space. Files are private.
import {
  OWNERSHIP_LABELS,
  OWNERSHIP_TYPES,
  PROPERTY_DOC_LABELS,
  PROPERTY_ID_TYPES,
  PROPERTY_ID_TYPE_LABELS,
  PROPERTY_REASON_LABELS,
  WALKTHROUGH_MAX_SECONDS,
  WALKTHROUGH_MIN_SECONDS,
  type OwnerPropertyVerification,
  type PropertyFileKind,
} from '@elite/shared';
import { submitPropertyVerificationAction } from '@/lib/owner-actions';
import { istDate, istDateTime } from '@/lib/format';

const STATUS: Record<OwnerPropertyVerification['status'], { text: string; tone: string }> = {
  not_started: { text: 'Not started', tone: '' },
  submitted: { text: 'With our team', tone: 'badge-warn' },
  verified: { text: 'Verified', tone: 'badge-ok' },
  changes_requested: { text: 'Changes needed', tone: 'badge-bad' },
};

export function PropertyVerificationCard({ spaceId, v }: { spaceId: number; v: OwnerPropertyVerification }) {
  const has = (k: PropertyFileKind) => v.uploaded.find((u) => u.kind === k);
  const editable = v.status === 'not_started' || v.status === 'changes_requested';
  const fileRow = (kind: PropertyFileKind, accept: string, hint: string, required: boolean) => {
    const done = has(kind);
    return (
      <div className="verif-file">
        <label htmlFor={`f-${kind}`}>
          {PROPERTY_DOC_LABELS[kind]} {required && <span className="req">*</span>}
          {done && <span className="badge badge-ok" style={{ marginLeft: 8 }}>✓ uploaded {istDate(done.uploadedAt)}</span>}
        </label>
        {editable && <input id={`f-${kind}`} name={kind} type="file" accept={accept} />}
        <span className="faint">{hint}</span>
      </div>
    );
  };
  const doc = 'image/jpeg,image/png,image/webp,application/pdf';
  return (
    <section id="verification" className="card stack">
      <div className="row">
        <h2 style={{ margin: 0 }}>Owner &amp; property verification</h2>
        <span className={`badge ${STATUS[v.status].tone}`}>{STATUS[v.status].text}</span>
      </div>
      <p className="faint" style={{ margin: 0 }}>
        To keep listings real, we confirm who you are, that the space is yours to rent out, and that it exists at this address.
        Your documents are private: only our verification team can open them. Our team will also visit the space.
      </p>
      {v.deadlineAt && v.status !== 'verified' && (
        <div className="alert alert-warn">Please send your documents by <strong>{istDateTime(v.deadlineAt)}</strong>, or the space will be paused until it is verified.</div>
      )}
      {v.status === 'changes_requested' && (
        <div className="fix-box">
          <strong>Our team asked you to update:</strong>
          {v.reasons.length > 0 && <ul>{v.reasons.map((r) => <li key={r}>{PROPERTY_REASON_LABELS[r]}</li>)}</ul>}
          {v.reviewNote && <p>“{v.reviewNote}”</p>}
        </div>
      )}
      {v.status === 'submitted' && <p className="muted" style={{ margin: 0 }}>Thanks! Your documents are with our team (sent {v.submittedAt ? istDateTime(v.submittedAt) : ''}). We will contact you to plan the site visit.</p>}
      {v.status === 'verified' && <p className="muted" style={{ margin: 0 }}>Verified {v.verifiedAt ? istDate(v.verifiedAt) : ''}. Customers see the ✔ Verified space badge.</p>}

      {editable && (
        <form action={`/owner/studios/${spaceId}/verification`} method="post" encType="multipart/form-data" className="stack" style={{ gap: 14 }}>
          <span className="hours-quick-label">1 · Your ID</span>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="idType">ID type <span className="req">*</span></label>
              <select id="idType" name="idType" defaultValue={v.idType ?? ''}>
                <option value="">Choose</option>
                {PROPERTY_ID_TYPES.map((t) => <option key={t} value={t}>{PROPERTY_ID_TYPE_LABELS[t]}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="idLast4">Last 4 characters of the ID number <span className="req">*</span></label>
              <input id="idLast4" name="idLast4" maxLength={4} defaultValue={v.idLast4 ?? ''} placeholder="e.g. 4321" />
              <span className="faint">We keep only these 4, never the full number.</span>
            </div>
          </div>
          {fileRow('id_front', doc, 'Photo or PDF. The name must match your account.', true)}
          {fileRow('id_back', doc, 'If your ID has a back side.', false)}

          <span className="hours-quick-label">2 · Proof the space is yours to rent out</span>
          <fieldset className="plain-fieldset row" style={{ gap: 16 }}>
            <legend className="sr-only">Do you own or rent the property?</legend>
            {OWNERSHIP_TYPES.map((o) => (
              <label key={o} className="check"><input type="radio" name="ownership" value={o} defaultChecked={(v.ownership ?? 'owns') === o} /> {OWNERSHIP_LABELS[o]}</label>
            ))}
          </fieldset>
          <p className="faint" style={{ margin: 0 }}>If you own it: Index II <em>or</em> the sale deed. If you rent it: the rent/lease agreement <em>and</em> an NOC from the property owner allowing hourly use.</p>
          {fileRow('index_ii', doc, 'Owners: property registration extract.', false)}
          {fileRow('sale_deed', doc, 'Owners: if you do not have Index II.', false)}
          {fileRow('rent_agreement', doc, 'Renters.', false)}
          {fileRow('noc', doc, 'Renters: signed by the property owner.', false)}

          <span className="hours-quick-label">3 · Address</span>
          {fileRow('electricity_bill', doc, 'From the last 3 months, for this address.', true)}

          <span className="hours-quick-label">4 · Walkthrough video</span>
          {fileRow('walkthrough', 'video/mp4,video/quicktime,video/webm', `${WALKTHROUGH_MIN_SECONDS}–${WALKTHROUGH_MAX_SECONDS} seconds. Start outside showing the building name or signboard, then walk into the space.`, true)}

          <div><button className="btn btn-ghost" type="submit">Save documents</button></div>
        </form>
      )}
      {editable && (
        <form action={submitPropertyVerificationAction} className="row">
          <input type="hidden" name="id" value={spaceId} />
          <button className="btn" type="submit" disabled={v.missing.length > 0}>Send for verification</button>
          <span className="faint">{v.missing.length ? `Still needed: ${v.missing.map((k) => PROPERTY_DOC_LABELS[k]).join(', ')}` : 'Everything is in. Send it to our team.'}</span>
        </form>
      )}
    </section>
  );
}
