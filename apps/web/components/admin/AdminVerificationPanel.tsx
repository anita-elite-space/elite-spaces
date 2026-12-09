import { ID_TYPES, type AdminPermission, type AdminTalentVerification, type TalentMediaItem } from '@elite/shared';
import { decideCheckAction } from '@/lib/admin-actions';
import { ID_TYPE_LABELS } from '@/components/VerificationPanel';

const LABELS: Record<string, { text: string; tone: string }> = {
  not_submitted: { text: 'Not submitted', tone: '' },
  pending: { text: 'Waiting for review', tone: 'badge-warn' },
  approved: { text: 'Approved', tone: 'badge-ok' },
  verified: { text: 'Confirmed', tone: 'badge-ok' },
  rejected: { text: 'Rejected', tone: 'badge-bad' },
};
const Status = ({ status }: { status: string }) => <span className={`badge ${LABELS[status]?.tone ?? ''}`}>{LABELS[status]?.text ?? status}</span>;

const KIND_LABELS: Record<string, string> = { id_front: 'ID front', id_back: 'ID back', selfie: 'Live selfie', audition: 'Audition' };

/** Approve / reject buttons with a required reason. */
function Decide({ talentId, check, extra }: { talentId: number; check: 'kyc' | 'audition' | 'social'; extra?: React.ReactNode }) {
  return (
    <form action={decideCheckAction} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="id" value={talentId} />
      <input type="hidden" name="check" value={check} />
      {extra}
      <div className="row">
        <input name="reason" required minLength={3} maxLength={500} placeholder="Reason (recorded and shown to the talent)" style={{ flex: 1, minWidth: 200 }} />
        <button className="btn btn-small" type="submit" name="decision" value="approve">Approve</button>
        <button className="btn btn-danger btn-small" type="submit" name="decision" value="reject">Reject</button>
      </div>
    </form>
  );
}

function MediaPreview({ m, canOpen }: { m: TalentMediaItem; canOpen: boolean }) {
  const src = `/admin/files/${m.id}`;
  return (
    <figure className="kyc-media">
      <figcaption>
        {KIND_LABELS[m.kind] ?? m.kind} · <Status status={m.status === 'pending' ? 'pending' : m.status} />
        {m.durationSeconds !== null && <span className="faint"> · {m.durationSeconds}s</span>}
      </figcaption>
      {!canOpen ? (
        <div className="kyc-locked">🔒 Needs “View talent documents”</div>
      ) : m.mimeType.startsWith('image/') ? (
        <a href={src} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={KIND_LABELS[m.kind]} loading="lazy" />
        </a>
      ) : m.mimeType.startsWith('video/') ? (
        <video src={src} controls preload="metadata" />
      ) : (
        <a href={src} target="_blank" rel="noopener noreferrer" className="video-link">📄 Open PDF</a>
      )}
    </figure>
  );
}

/** Admin view of a talent's private verification (Phase 3b). Opening ID files needs talent.kyc; each view is logged. */
export function AdminVerificationPanel({ talentId, v, permissions }: { talentId: number; v: AdminTalentVerification; permissions: AdminPermission[] }) {
  const canKyc = permissions.includes('talent.kyc');
  const canManage = permissions.includes('talent.manage');
  const idMedia = v.media.filter((m) => m.kind !== 'audition');
  const auditionMedia = v.media.filter((m) => m.kind === 'audition');
  return (
    <section id="verification" className="card stack">
      <h2 style={{ margin: 0 }}>🔐 Verification</h2>
      <p className="faint" style={{ margin: 0 }}>Private. Opening an ID or selfie is recorded in the audit log.</p>

      <div className="verify-grid">
        {/* ID */}
        <div className="verify-block stack">
          <div className="row"><strong>🪪 ID + selfie</strong><Status status={v.kyc.status} /></div>
          {v.kyc.idType && <span className="faint">{ID_TYPE_LABELS[v.kyc.idType]} ••••{v.kyc.idLast4}</span>}
          {v.kyc.note && <span className="faint">Note: {v.kyc.note}</span>}
          <div className="kyc-media-row">{idMedia.map((m) => <MediaPreview key={m.id} m={m} canOpen={canKyc} />)}</div>
          {canKyc && v.kyc.status !== 'approved' && (
            <Decide
              talentId={talentId}
              check="kyc"
              extra={
                v.kyc.status !== 'pending' ? (
                  <div className="form-grid">
                    <select name="idType" defaultValue={v.kyc.idType ?? 'pan'} aria-label="ID type">
                      {ID_TYPES.map((t) => <option key={t} value={t}>{ID_TYPE_LABELS[t]}</option>)}
                    </select>
                    <input name="idLast4" maxLength={4} pattern="[A-Za-z0-9]{4}" defaultValue={v.kyc.idLast4 ?? ''} placeholder="Last 4 (checked offline)" aria-label="Last 4 characters" />
                  </div>
                ) : undefined
              }
            />
          )}
        </div>

        {/* Audition */}
        <div className="verify-block stack">
          <div className="row"><strong>🎬 Audition</strong><Status status={v.audition.status} /></div>
          {v.audition.note && <span className="faint">Note: {v.audition.note}</span>}
          <div className="kyc-media-row">{auditionMedia.map((m) => <MediaPreview key={m.id} m={m} canOpen={canManage} />)}</div>
          {canManage && v.audition.status === 'pending' && <Decide talentId={talentId} check="audition" />}
        </div>

        {/* Social */}
        <div className="verify-block stack">
          <div className="row"><strong>📱 Social ownership</strong><Status status={v.social.status} /></div>
          {v.social.code && <span className="faint">Code: <strong>{v.social.code}</strong></span>}
          {v.social.handle && v.social.platform && (
            <a
              className="video-link"
              href={v.social.platform === 'instagram' ? `https://www.instagram.com/${encodeURIComponent(v.social.handle)}/` : `https://www.youtube.com/@${encodeURIComponent(v.social.handle)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open {v.social.platform === 'instagram' ? 'Instagram' : 'YouTube'} @{v.social.handle} ↗ (check the code is in the bio)
            </a>
          )}
          {v.social.note && <span className="faint">Note: {v.social.note}</span>}
          {canManage && v.social.status === 'pending' && <Decide talentId={talentId} check="social" />}
        </div>
      </div>
    </section>
  );
}
