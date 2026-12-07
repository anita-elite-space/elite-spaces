import Link from 'next/link';
import type { SpaceSummary } from '@elite/shared';
import { rupees, SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';

export function SpaceCard({ space }: { space: SpaceSummary }) {
  return (
    <Link href={`/spaces/${space.slug}`} className="space-card">
      <div className="photo-wrap">
        {space.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- owner-provided links from any host
          <img className="photo" src={space.photoUrl} alt={space.name} loading="lazy" />
        ) : (
          <div className="photo" />
        )}
        <span className={`type-pill type-${space.spaceType}`}>
          {SPACE_TYPE_EMOJI[space.spaceType]} {SPACE_TYPE_LABELS[space.spaceType]}
        </span>
      </div>
      <div className="body">
        <p className="title">{space.name}</p>
        <p className="faint" style={{ margin: '0 0 8px' }}>
          📍 {space.locality}
          {space.ratingAvg !== null && (
            <span className="rating">
              {' '}
              · ★ {space.ratingAvg.toFixed(1)} ({space.ratingCount})
            </span>
          )}
        </p>
        <div className="row">
          <span className="price">
            {rupees(space.pricePerHourPaise)} <small>/ hour</small>
          </span>
          <span className="spacer" />
          {space.instantBook ? <span className="badge badge-ok">⚡ Instant book</span> : <span className="badge">Request to book</span>}
        </div>
      </div>
    </Link>
  );
}
