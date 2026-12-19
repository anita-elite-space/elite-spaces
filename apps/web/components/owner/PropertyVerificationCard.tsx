// Owner & property verification on the owner's space page, kept compact: ID details and own/rent in one row,
// then ONE upload row (choose the document from a dropdown, pick the file, upload) and a ✓ list with a View link per
// document. A new space sends its documents with "Send for review"; they can be changed until then and are locked
// afterwards. Live spaces (or documents our team sent back) use this card's own "Send". Files are private.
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

/** Documents that matter for this owner (owns vs rents), with a short hint for the dropdown. */
function documentsFor(ownership: OwnerPropertyVerification['ownership']): { kind: PropertyFileKind; hint: string }[] {
  return [
    { kind: 'id_front', hint: 'required' },
    { kind: 'id_back', hint: 'if your ID has a back' },
    ...(ownership === 'rents'
      ? [{ kind: 'rent_agreement' as const, hint: 'required' }, { kind: 'noc' as const, hint: 'required, signed by the property owner' }]
      : [{ kind: 'index_ii' as const, hint: 'or the sale deed' }, { kind: 'sale_deed' as const, hint: 'if you have no Index II' }]),
    { kind: 'electricity_bill', hint: 'last 3 months, this address' },
    { kind: 'walkthrough', hint: `optional, video ${WALKTHROUGH_MIN_SECONDS}–${WALKTHROUGH_MAX_SECONDS} s, start at the signboard` },
  ];
}

export function PropertyVerificationCard({ spaceId, v, uploadUrl }: { spaceId: number; v: OwnerPropertyVerification; uploadUrl?: string }) {
  const editable = v.editable;
  const uploaded = new Map(v.uploaded.map((u) => [u.kind, u]));
  const docs = documentsFor(v.ownership);
  const firstMissing = v.missing[0] ?? docs.find((d) => !uploaded.has(d.kind))?.kind ?? 'id_front';
  /** Every document for this owner: uploaded (with View), needed, or optional. */
  const docList = (
    <ul className="verif-list">
      {docs.map((d) => {
        const file = uploaded.get(d.kind);
        const needed = v.missing.includes(d.kind);
        return (
          <li key={d.kind} className={file ? 'done' : needed ? 'needed' : ''}>
            <span aria-hidden>{file ? '✓' : needed ? '•' : '○'}</span> {PROPERTY_DOC_LABELS[d.kind]}
            <span className="faint">{file ? ` · uploaded ${istDate(file.uploadedAt)}` : needed ? ' · needed' : ` · ${d.hint}`}</span>
            {file && (
              <>
                {' · '}
                <a href={`/owner/studios/${spaceId}/verification/files/${file.fileId}`} target="_blank" rel="noopener noreferrer">View</a>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section id="verification" className="card stack">
      <div className="row">
        <h2 style={{ margin: 0 }}>Owner &amp; property verification</h2>
        <span className={`badge ${STATUS[v.status].tone}`}>{STATUS[v.status].text}</span>
      </div>
      <p className="faint" style={{ margin: 0 }}>
        We confirm who you are, that the space is yours to rent out, and that it exists at this address (our team also visits).
        Only you and our verification team can open your documents.
      </p>
      {editable && !v.sendSeparately && (
        <p className="alert alert-info" style={{ margin: 0 }}>
          Your documents are sent to our team together with your space when you press <a href="#submit">Send for review</a>.
          Until then you can change them; after that they are locked.
        </p>
      )}
      {v.status === 'submitted' && <p className="faint" style={{ margin: 0 }}>Locked while our team checks them. You can change them only if we ask for anything.</p>}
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

      {editable ? (
        <form action={uploadUrl ?? `/owner/studios/${spaceId}/verification`} method="post" encType="multipart/form-data" className="stack verif-form">
          <div className="verif-step verif-controls">
            <h3 className="verif-step-title"><span className="verif-step-num">1</span> About you and the property</h3>
            <div className="verif-row">
              <div className="field">
                <label htmlFor="idType">Which ID will you upload?</label>
                <select id="idType" name="idType" defaultValue={v.idType ?? ''}>
                  <option value="">Choose your ID</option>
                  {PROPERTY_ID_TYPES.map((t) => <option key={t} value={t}>{PROPERTY_ID_TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="idLast4">Last 4 digits of that ID</label>
                <input id="idLast4" name="idLast4" maxLength={4} defaultValue={v.idLast4 ?? ''} placeholder="4321" />
              </div>
              <div className="field">
                <label htmlFor="ownership">Do you own or rent this space?</label>
                <select id="ownership" name="ownership" defaultValue={v.ownership ?? 'owns'}>
                  {OWNERSHIP_TYPES.map((o) => <option key={o} value={o}>{OWNERSHIP_LABELS[o]}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="verif-step">
            <h3 className="verif-step-title verif-controls"><span className="verif-step-num">2</span> Upload your documents, one at a time</h3>
            <div className="verif-row verif-upload verif-controls">
              <div className="field">
                <label htmlFor="kind">What are you uploading now?</label>
                <select id="kind" name="kind" defaultValue={firstMissing}>
                  {docs.map((d) => (
                    <option key={d.kind} value={d.kind}>
                      {uploaded.has(d.kind) ? '✓ ' : ''}{PROPERTY_DOC_LABELS[d.kind]}{uploaded.has(d.kind) ? ', uploaded' : v.missing.includes(d.kind) ? ', needed' : ` (${d.hint})`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="file">Choose the file</label>
                <input id="file" name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm" />
              </div>
              <button className="btn" type="submit">Upload</button>
            </div>
            <span className="faint verif-controls">Photo or PDF for documents; a video for the walkthrough. Uploading the same document again replaces it. Changed step 1? Tap Upload to save it.</span>
            <h4 className="verif-list-title">Your documents</h4>
            {docList}
          </div>
        </form>
      ) : (
        docList
      )}


      {editable && !v.sendSeparately && v.missing.length > 0 && (
        <p className="faint" style={{ margin: 0 }}>Still needed before Send for review: {v.missing.map((k) => PROPERTY_DOC_LABELS[k]).join(', ')}</p>
      )}

      {editable && v.sendSeparately && (
        <form action={submitPropertyVerificationAction} className="stack" style={{ gap: 10 }}>
          <input type="hidden" name="id" value={spaceId} />
          <label className="check">
            <input type="checkbox" name="declaration" value="yes" required /> I agree that all the provided documents are correct, genuine and belong to me and this property. <span className="req">*</span>
          </label>
          <div className="row">
            <button className="btn" type="submit" disabled={v.missing.length > 0}>Send for verification</button>
            <span className="faint">{v.missing.length ? `Still needed: ${v.missing.map((k) => PROPERTY_DOC_LABELS[k]).join(', ')}` : 'Everything is in.'}</span>
          </div>
        </form>
      )}
    </section>
  );
}
