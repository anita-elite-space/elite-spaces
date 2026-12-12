import { MAX_PORTFOLIO_PHOTOS, MAX_PORTFOLIO_VIDEOS, type TalentMediaItem } from '@elite/shared';
import { deleteMediaAction, reviewMediaAction, toggleShowcaseAction } from '@/lib/admin-actions';
import { SHOWCASE_ENABLED, SHOWCASE_MAX_SECONDS } from '@elite/shared';

const STATUS: Record<string, { text: string; tone: string }> = {
  processing: { text: 'Adding watermark…', tone: 'badge-warn' },
  pending: { text: 'Waiting for review', tone: 'badge-warn' },
  approved: { text: 'Live', tone: 'badge-ok' },
  rejected: { text: 'Rejected', tone: 'badge-bad' },
  failed: { text: 'Processing failed', tone: 'badge-bad' },
};

/** Admin review of a talent's watermarked portfolio (Phase 3a). */
export function AdminPortfolioPanel({ talentId, items }: { talentId: number; items: TalentMediaItem[] }) {
  const waiting = items.filter((m) => m.status === 'pending').length;
  return (
    <section id="portfolio" className="card stack">
      <div className="row">
        <h2 style={{ margin: 0 }}>Portfolio</h2>
        {waiting > 0 && <span className="badge badge-warn">{waiting} waiting for review</span>}
      </div>
      <p className="faint" style={{ margin: 0 }}>
        Check each item is the talent’s own work and shows no phone numbers, emails, handles or other contact details. Approved items appear
        on the public profile with our watermark.
      </p>
      {items.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No photos or videos yet.</p>
      ) : (
        <div className="pf-grid">
          {items.map((m) => {
            const s = STATUS[m.status] ?? { text: m.status, tone: '' };
            const src = `/admin/files/${m.id}`;
            return (
              <figure key={m.id} className="pf-tile">
                <div className="pf-media">
                  {m.status === 'processing' || m.status === 'failed' ? (
                    <div className="pf-placeholder">{m.status === 'processing' ? 'Processing…' : 'Failed'}</div>
                  ) : m.kind === 'photo' ? (
                    <a href={src} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="Portfolio photo" loading="lazy" />
                    </a>
                  ) : (
                    <video src={src} controls preload="metadata" />
                  )}
                </div>
                <figcaption className="stack" style={{ gap: 6 }}>
                  <span className={`badge ${s.tone}`}>{s.text}{m.durationSeconds ? ` · ${m.durationSeconds}s` : ''}</span>
                  {m.reviewNote && <span className="faint">{m.reviewNote}</span>}
                  {m.status !== 'processing' && m.status !== 'failed' && (
                    <form action={reviewMediaAction} className="stack" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={talentId} />
                      <input type="hidden" name="mediaId" value={m.id} />
                      <input name="reason" required minLength={3} maxLength={500} placeholder="Reason" />
                      <div className="row" style={{ gap: 6 }}>
                        {m.status !== 'approved' && <button className="btn btn-small" type="submit" name="decision" value="approve">Approve</button>}
                        {m.status !== 'rejected' && <button className="btn btn-danger btn-small" type="submit" name="decision" value="reject">Reject</button>}
                      </div>
                    </form>
                  )}
                  {SHOWCASE_ENABLED && m.kind === 'video' && m.status === 'approved' && (
                    m.durationSeconds !== null && m.durationSeconds <= SHOWCASE_MAX_SECONDS ? (
                      <form action={toggleShowcaseAction}>
                        <input type="hidden" name="id" value={talentId} />
                        <input type="hidden" name="mediaId" value={m.id} />
                        <input type="hidden" name="show" value={String(m.showcaseHidden)} />
                        <button className="linklike" type="submit">{m.showcaseHidden ? '▶ Show in Showcase' : 'Keep out of Showcase'}</button>
                      </form>
                    ) : (
                      <span className="faint">Over {SHOWCASE_MAX_SECONDS}s: not in Showcase</span>
                    )
                  )}
                  {m.status !== 'processing' && (
                    <form action={deleteMediaAction}>
                      <input type="hidden" name="id" value={talentId} />
                      <input type="hidden" name="mediaId" value={m.id} />
                      <button className="linklike" type="submit">Delete</button>
                    </form>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
      <details>
        <summary className="strong-link" style={{ cursor: 'pointer' }}>Upload for this talent (approved straight away)</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <form action={`/admin/talent/${talentId}/upload/photos`} method="post" encType="multipart/form-data" className="row">
            <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-small" type="submit">Upload photos (max {MAX_PORTFOLIO_PHOTOS})</button>
          </form>
          <form action={`/admin/talent/${talentId}/upload/videos`} method="post" encType="multipart/form-data" className="row">
            <input name="video" type="file" accept="video/mp4,video/quicktime,video/webm" required style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-small" type="submit">Upload video (max {MAX_PORTFOLIO_VIDEOS})</button>
          </form>
        </div>
      </details>
    </section>
  );
}
