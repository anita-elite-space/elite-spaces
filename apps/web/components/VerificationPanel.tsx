import { ID_TYPES, MAX_AUDITION_SECONDS, type MyTalentProfile } from '@elite/shared';
import { getSocialCodeAction, submitSocialAction } from '@/lib/actions';

export const ID_TYPE_LABELS: Record<string, string> = {
  pan: 'PAN card',
  aadhaar_masked: 'Masked Aadhaar',
  passport: 'Passport',
  driving_licence: 'Driving licence',
  voter_id: 'Voter ID',
};

const CHECK_LABELS: Record<string, { text: string; tone: string }> = {
  not_submitted: { text: 'Not started', tone: '' },
  pending: { text: 'Waiting for review', tone: 'badge-warn' },
  approved: { text: 'Approved ✓', tone: 'badge-ok' },
  verified: { text: 'Confirmed ✓', tone: 'badge-ok' },
  rejected: { text: 'Not approved', tone: 'badge-bad' },
};

function Status({ status }: { status: string }) {
  const s = CHECK_LABELS[status] ?? { text: status, tone: '' };
  return <span className={`badge ${s.tone}`}>{s.text}</span>;
}

/** The talent's private verification steps (Phase 3b). Uploads go to /me/talent/upload/* (streamed to the API). */
export function VerificationPanel({ profile }: { profile: MyTalentProfile }) {
  const { kyc, audition, social } = profile.verification;
  const blocked = profile.status === 'blocked';
  return (
    <section id="verification" className="stack" style={{ gap: 16 }}>
      <div>
        <h2 style={{ margin: 0 }}>🔐 Verification</h2>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Private: only the Elite Spaces team sees these. Verified talent get badges (✅ ID Verified, ⭐ Pro) and appear in search.
        </p>
      </div>

      {/* ---------------------------------------------------- ID + selfie */}
      <div className="card stack verify-card">
        <div className="row">
          <h3 style={{ margin: 0 }}>🪪 ID and live selfie</h3>
          <Status status={kyc.status} />
        </div>
        {kyc.note && kyc.status === 'rejected' && <div className="alert alert-warn">Message from our team: {kyc.note}</div>}
        {kyc.idType && <p className="faint" style={{ margin: 0 }}>Submitted: {ID_TYPE_LABELS[kyc.idType]} ending ••••{kyc.idLast4}</p>}
        {kyc.status !== 'approved' && kyc.status !== 'pending' && !blocked && (
          <form action="/me/talent/upload/kyc" method="post" encType="multipart/form-data" className="stack">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="idType">ID type</label>
                <select id="idType" name="idType" defaultValue="pan" required>
                  {ID_TYPES.map((t) => <option key={t} value={t}>{ID_TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="idLast4">Last 4 characters of the ID number</label>
                <input id="idLast4" name="idLast4" required minLength={4} maxLength={4} pattern="[A-Za-z0-9]{4}" placeholder="e.g. 4F2K" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="idFront">ID photo (front)</label>
                <input id="idFront" name="idFront" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required />
              </div>
              <div className="field">
                <label htmlFor="idBack">ID photo (back, optional)</label>
                <input id="idBack" name="idBack" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
              </div>
              <div className="field span-2">
                <label htmlFor="selfie">Live selfie (opens your front camera on a phone)</label>
                <input id="selfie" name="selfie" type="file" accept="image/*" capture="user" required />
              </div>
            </div>
            <div className="alert alert-warn">
              For Aadhaar, upload only a <strong>masked Aadhaar</strong> (the first 8 digits hidden). You can download one from the
              official myAadhaar site. Never type your full ID number anywhere.
            </div>
            <div><button className="btn" type="submit">Upload ID and selfie</button></div>
            <p className="faint" style={{ margin: 0 }}>JPG, PNG or PDF, up to 10 MB each. Hidden location data is removed from photos.</p>
          </form>
        )}
        {kyc.status === 'pending' && <p className="muted" style={{ margin: 0 }}>Thanks! We will check your ID and selfie, usually within 48 hours.</p>}
      </div>

      {/* ---------------------------------------------------- audition */}
      <div className="card stack verify-card">
        <div className="row">
          <h3 style={{ margin: 0 }}>🎬 60-second audition video</h3>
          <Status status={audition.status} />
        </div>
        {audition.note && audition.status === 'rejected' && <div className="alert alert-warn">Message from our team: {audition.note}</div>}
        {audition.status !== 'approved' && audition.status !== 'pending' && !blocked && (
          <form action="/me/talent/upload/audition" method="post" encType="multipart/form-data" className="stack">
            <div className="field">
              <label htmlFor="video">Your best 60 seconds (max {MAX_AUDITION_SECONDS} seconds, up to 150 MB)</label>
              <input id="video" name="video" type="file" accept="video/mp4,video/quicktime,video/webm" required />
            </div>
            <div><button className="btn" type="submit">Upload audition</button></div>
            <p className="faint" style={{ margin: 0 }}>Private: only our team watches it. Large videos can take a minute to upload.</p>
          </form>
        )}
        {audition.status === 'pending' && <p className="muted" style={{ margin: 0 }}>Our team will watch your audition soon.</p>}
      </div>

      {/* ---------------------------------------------------- social ownership */}
      <div className="card stack verify-card">
        <div className="row">
          <h3 style={{ margin: 0 }}>📱 Social media ownership</h3>
          <Status status={social.status} />
        </div>
        {social.note && social.status === 'rejected' && <div className="alert alert-warn">Message from our team: {social.note}</div>}
        {social.status !== 'verified' && !blocked && (
          !social.code ? (
            <form action={getSocialCodeAction} className="stack">
              <p className="muted" style={{ margin: 0 }}>Prove your Instagram or YouTube account is yours: we give you a code to put in your bio for a day.</p>
              <div><button className="btn btn-ghost" type="submit">Get my code</button></div>
            </form>
          ) : (
            <form action={submitSocialAction} className="stack">
              <div className="social-code">
                <span className="faint">Your code</span>
                <strong>{social.code}</strong>
                <span className="faint">Add it anywhere in your bio, then fill in below.</span>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="platform">Platform</label>
                  <select id="platform" name="platform" defaultValue={social.platform ?? 'instagram'}>
                    <option value="instagram">Instagram</option>
                    <option value="youtube">YouTube</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="handle">Your handle (private)</label>
                  <input id="handle" name="handle" required maxLength={31} defaultValue={social.handle ?? ''} placeholder="yourhandle" autoComplete="off" />
                </div>
              </div>
              <div><button className="btn" type="submit">{social.status === 'pending' ? 'Update' : 'The code is in my bio'}</button></div>
              <p className="faint" style={{ margin: 0 }}>Your handle is never shown to customers. You can remove the code after we confirm.</p>
            </form>
          )
        )}
      </div>
    </section>
  );
}
