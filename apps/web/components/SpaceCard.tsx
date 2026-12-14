import Link from 'next/link';
import type { SpaceSummary } from '@elite/shared';
import { rupees, SPACE_TYPE_LABELS } from '@/lib/format';

export function SpaceCard({ space }: { space: SpaceSummary }) {
  return (
    <Link href={`/spaces/${space.slug}`} className={`space-card type-${space.spaceType}`}>
      <div className="photo-wrap">
        {space.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- owner-provided links from any host
          <img className="photo" src={space.photoUrl} alt={space.name} loading="lazy" />
        ) : (
          <div className="photo photo-empty" aria-hidden>
            <span>{space.name.slice(0, 1).toUpperCase()}</span>
          </div>
        )}
        <span className="photo-shade" aria-hidden />
        <span className="type-pill">
          {SPACE_TYPE_LABELS[space.spaceType]}{space.activities.length > 1 ? ` +${space.activities.length - 1}` : ''}
        </span>
        <span className="price-tag">
          {space.fromPricePerHourPaise < space.pricePerHourPaise ? <small>from </small> : null}
          {rupees(space.fromPricePerHourPaise)}
          <small>/hr</small>
        </span>
      </div>
      <div className="body">
        <p className="title">{space.name}{space.verifiedSpace && <span className="verified-badge" title="Owner and property checked by Elite Spaces">✔ Verified</span>}</p>
        <div className="row" style={{ gap: 8 }}>
          <span className="faint">{space.locality}, {space.city}{space.capacity ? ` · up to ${space.capacity} people` : ''}</span>
          {space.ratingAvg !== null && (
            <span className="rating">
              ★ {space.ratingAvg.toFixed(1)} <span className="faint">({space.ratingCount})</span>
            </span>
          )}
          <span className="spacer" />
          {space.instantBook ? <span className="badge badge-ok">Instant</span> : <span className="badge">On request</span>}
        </div>
      </div>
    </Link>
  );
}
