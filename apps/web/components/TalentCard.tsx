import Link from 'next/link';
import type { TalentSummary } from '@elite/shared';
import { BADGE_ICONS, BADGE_LABELS, EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, rupees, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS, TALENT_CATEGORY_TONE, talentDisplayName } from '@/lib/format';

export function TalentCard({ talent }: { talent: TalentSummary }) {
  const name = talentDisplayName(talent);
  return (
    <Link href={`/talent/${talent.slug}`} className={`talent-card ${TALENT_CATEGORY_TONE[talent.category]}`}>
      <div className="talent-photo">
        {talent.coverMediaId ? (
          // eslint-disable-next-line @next/next/no-img-element -- watermarked photo streamed by our own site
          <img src={`/talent/${talent.slug}/media/${talent.coverMediaId}`} alt={name} loading="lazy" />
        ) : (
          <span className="talent-photo-empty" aria-hidden>{TALENT_CATEGORY_EMOJI[talent.category]}</span>
        )}
        <span className="photo-shade" aria-hidden />
        <span className="type-pill">
          {TALENT_CATEGORY_EMOJI[talent.category]} {TALENT_CATEGORY_LABELS[talent.category]}
        </span>
        <span className={`video-pill tier-pill tier-${talent.badge}`}>{BADGE_ICONS[talent.badge]} {BADGE_LABELS[talent.badge]}</span>
        <div className="talent-name">
          <strong>{name}</strong>
          <span>{talent.policeVerified ? '🛡️ ' : ''}{talent.stageName ? `${talent.firstName} · ` : ''}📍 {talent.city}{talent.experienceYears ? ` · ${talent.experienceYears}+ yrs` : ''}</span>
        </div>
      </div>
      <div className="body">
        <p className="talent-headline">{talent.headline}</p>
        {talent.eventTypes.length > 0 && (
          <div className="event-tags">
            {talent.eventTypes.slice(0, 3).map((e) => (
              <span key={e} className="event-tag" title={EVENT_TYPE_LABELS[e]}>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</span>
            ))}
            {talent.eventTypes.length > 3 && <span className="event-tag">+{talent.eventTypes.length - 3}</span>}
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <span className="price">{talent.startingPricePaise != null ? <>From {rupees(talent.startingPricePaise)}</> : <span className="faint">Price on request</span>}</span>
          <span className="spacer" />
          <span className="view-link">View profile →</span>
        </div>
      </div>
    </Link>
  );
}
