import { MAX_PORTFOLIO_PHOTOS, MAX_PORTFOLIO_VIDEO_SECONDS, MAX_PORTFOLIO_VIDEOS, SHOWCASE_ENABLED, type TalentMediaItem } from '@elite/shared';
import { deleteMyMediaAction } from '@/lib/actions';

const STATUS: Record<string, { text: string; tone: string }> = {
  processing: { text: 'Adding watermark…', tone: 'badge-warn' },
  pending: { text: 'Waiting for review', tone: 'badge-warn' },
  approved: { text: 'Live ✓', tone: 'badge-ok' },
  rejected: { text: 'Not approved', tone: 'badge-bad' },
  failed: { text: 'Could not process', tone: 'badge-bad' },
};

const active = (m: TalentMediaItem) => m.status === 'processing' || m.status === 'pending' || m.status === 'approved';

/** The talent's own portfolio (Phase 3a): upload, see review status, delete. */
export function PortfolioManager({ items, blocked }: { items: TalentMediaItem[]; blocked: boolean }) {
  const photos = items.filter((m) => m.kind === 'photo');
  const videos = items.filter((m) => m.kind === 'video');
  const photoSlots = MAX_PORTFOLIO_PHOTOS - photos.filter(active).length;
  const videoSlots = MAX_PORTFOLIO_VIDEOS - videos.filter(active).length;

  const tile = (m: TalentMediaItem) => {
    const s = STATUS[m.status] ?? { text: m.status, tone: '' };
    const src = `/me/talent/media/${m.id}`;
    return (
      <figure key={m.id} className="pf-tile">
        <div className="pf-media">
          {m.status === 'processing' ? (
            <div className="pf-placeholder">Processing…</div>
          ) : m.status === 'failed' ? (
            <div className="pf-placeholder">Failed</div>
          ) : m.kind === 'photo' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="Portfolio photo" loading="lazy" />
          ) : (
            <video src={src} controls preload="metadata" />
          )}
        </div>
        <figcaption className="stack" style={{ gap: 4 }}>
          <span className={`badge ${s.tone}`}>{s.text}</span>
          {m.reviewNote && m.status !== 'approved' && <span className="faint">{m.reviewNote}</span>}
          {m.status !== 'processing' && !blocked && (
            <form action={deleteMyMediaAction}>
              <input type="hidden" name="mediaId" value={m.id} />
              <button className="linklike" type="submit">Delete</button>
            </form>
          )}
        </figcaption>
      </figure>
    );
  };

  return (
    <section id="portfolio" className="card stack" style={{ gap: 16 }}>
      <div>
        <h2 style={{ margin: 0 }}>Portfolio</h2>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Up to {MAX_PORTFOLIO_PHOTOS} photos and {MAX_PORTFOLIO_VIDEOS} videos of your own work. We add the Elite Spaces watermark,
          and our team checks each one before customers see it.
        </p>
      </div>
      <div className="alert alert-warn">
        No phone numbers, emails, Instagram/YouTube handles or logos with contact details inside your photos or videos. Such items are rejected.
      </div>

      <div className="stack" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>Photos <span className="faint">({photos.filter(active).length}/{MAX_PORTFOLIO_PHOTOS})</span></h3>
        {photos.length > 0 && <div className="pf-grid">{photos.map(tile)}</div>}
        {!blocked && photoSlots > 0 && (
          <form action="/me/talent/upload/photos" method="post" encType="multipart/form-data" className="row">
            <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required style={{ flex: 1, minWidth: 220 }} />
            <button className="btn" type="submit">Upload photos</button>
            <span className="faint">JPG or PNG, up to 10 MB each. You can add {photoSlots} more.</span>
          </form>
        )}
      </div>

      <div className="stack" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>Videos <span className="faint">({videos.filter(active).length}/{MAX_PORTFOLIO_VIDEOS})</span></h3>
        {videos.length > 0 && <div className="pf-grid">{videos.map(tile)}</div>}
        {!blocked && videoSlots > 0 && (
          <form action="/me/talent/upload/videos" method="post" encType="multipart/form-data" className="row">
            <input name="video" type="file" accept="video/mp4,video/quicktime,video/webm" required style={{ flex: 1, minWidth: 220 }} />
            <button className="btn" type="submit">Upload video</button>
            <span className="faint">MP4 or MOV, up to {MAX_PORTFOLIO_VIDEO_SECONDS / 60} minutes and 150 MB.</span>
          </form>
        )}
        {SHOWCASE_ENABLED && <p className="faint" style={{ margin: 0 }}>▶ Approved videos up to 60 seconds also appear in the <a href="/showcase">Showcase</a> feed.</p>}
        {videos.some((v) => v.status === 'processing') && <p className="faint" style={{ margin: 0 }}>Reload the page in a minute to see the watermarked video.</p>}
      </div>
    </section>
  );
}
