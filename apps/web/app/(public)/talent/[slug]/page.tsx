import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { TalentProfile } from '@elite/shared';
import { api, ApiError, getMe } from '@/lib/api';
import {
  BADGE_HELP,
  BADGE_ICONS,
  BADGE_LABELS,
  EVENT_TYPE_EMOJI,
  EVENT_TYPE_LABELS,
  rupees,
  TALENT_CATEGORY_EMOJI,
  TALENT_CATEGORY_LABELS,
  TALENT_CATEGORY_TONE,
  talentDisplayName,
} from '@/lib/format';
import { InterestForm } from '@/components/InterestForm';
import { ConductGate } from '@/components/ConductGate';
import { ReportLink } from '@/components/ReportLink';

type Params = { params: Promise<{ slug: string }> };

async function load(slug: string): Promise<TalentProfile | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  try {
    return await api<TalentProfile>(`/api/talent/${slug}`, { auth: false });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await load((await params).slug);
  return t ? { title: `${talentDisplayName(t)}, ${TALENT_CATEGORY_LABELS[t.category]} in ${t.city}`, description: t.headline } : { title: 'Profile not found' };
}

const PROMISES = [
  { icon: '🛡️', text: 'Verified by our team' },
  { icon: '💳', text: 'Pay safely through Elite Spaces' },
  { icon: '🔁', text: 'Replacement guarantee if the talent cancels' },
  { icon: '🧑‍💼', text: 'An event coordinator for your booking' },
];

export default async function TalentProfilePage({ params }: Params) {
  const { slug } = await params;
  const [t, me] = await Promise.all([load(slug), getMe()]);
  if (!t) notFound();
  const name = talentDisplayName(t);

  return (
    <>
      <section className={`profile-hero ${TALENT_CATEGORY_TONE[t.category]}`}>
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="container profile-hero-grid">
          <div className="profile-avatar">
            {t.coverMediaId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/talent/${t.slug}/media/${t.coverMediaId}`} alt={name} />
            ) : (
              <span aria-hidden>{TALENT_CATEGORY_EMOJI[t.category]}</span>
            )}
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <Link href="/talent" className="back-link">← All talent</Link>
            <div className="row" style={{ gap: 8 }}>
              <span className="eyebrow-x">{TALENT_CATEGORY_EMOJI[t.category]} {TALENT_CATEGORY_LABELS[t.category]}</span>
              <span className={`tier tier-${t.badge} tier-glow`} title={BADGE_HELP[t.badge]}>{BADGE_ICONS[t.badge]} {BADGE_LABELS[t.badge]}</span>
            </div>
            <h1 className="page-hero-title">{name}</h1>
            {t.policeVerified && <span className="police-badge">🛡️ Police verified: can perform at events with children</span>}
            {t.stageName && <p className="hero-sub" style={{ marginTop: -6 }}>{t.firstName}</p>}
            <p className="hero-sub">{t.headline}</p>
            <ul className="perks">
              <li>📍 {t.city}</li>
              {t.experienceYears ? <li>⭐ {t.experienceYears}+ years</li> : null}
              {t.languages ? <li>🗣️ {t.languages}</li> : null}
              {t.teamSize > 1 ? <li>👥 Team of {t.teamSize}</li> : null}
              {t.travelCities.length > 0 ? <li>✈️ Also {t.travelCities.join(', ')}</li> : null}
              <li>
                💰{' '}
                {t.startingPricePaise != null
                  ? t.priceMaxPaise != null && t.priceMaxPaise > t.startingPricePaise
                    ? `${rupees(t.startingPricePaise)} – ${rupees(t.priceMaxPaise)}`
                    : `From ${rupees(t.startingPricePaise)}`
                  : 'Price on request'}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <div className="container section">
        <div className="detail">
          <div className="stack" style={{ gap: 32 }}>
            {t.eventTypes.length > 0 && (
              <section className="stack">
                <h2 style={{ margin: 0 }}>Available for</h2>
                <div className="event-tags big">
                  {t.eventTypes.map((e) => (
                    <span key={e} className="event-tag">{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</span>
                  ))}
                </div>
              </section>
            )}

            {t.styles && (
              <section className="stack">
                <h2 style={{ margin: 0 }}>Styles</h2>
                <div className="event-tags big">
                  {t.styles.split(',').map((s) => s.trim()).filter(Boolean).map((s) => <span key={s} className="event-tag">🎵 {s}</span>)}
                </div>
              </section>
            )}

            {t.bio && (
              <section className="stack">
                <h2 style={{ margin: 0 }}>About</h2>
                <p className="muted pre-line" style={{ margin: 0 }}>{t.bio}</p>
              </section>
            )}

            {t.pastEvents && (
              <section className="stack">
                <h2 style={{ margin: 0 }}>Past events</h2>
                <p className="muted pre-line" style={{ margin: 0 }}>{t.pastEvents}</p>
              </section>
            )}

            <section className="stack">
              <h2 style={{ margin: 0 }}>Portfolio</h2>
              {t.portfolio.length === 0 ? (
                <div className="portfolio-soon">
                  <span aria-hidden>🎬</span>
                  <div>
                    <strong>Performance videos on request</strong>
                    <p className="muted" style={{ margin: 0 }}>Send an enquiry and our team will share {name}’s showreel with you.</p>
                  </div>
                </div>
              ) : (
                <>
                  {t.portfolio.some((p) => p.kind === 'video') && (
                    <div className="video-grid">
                      {t.portfolio.filter((p) => p.kind === 'video').map((p) => (
                        <figure key={p.id} className="video-card">
                          <video src={`/talent/${t.slug}/media/${p.id}`} controls preload="metadata" playsInline controlsList="nodownload" />
                        </figure>
                      ))}
                    </div>
                  )}
                  {t.portfolio.some((p) => p.kind === 'photo') && (
                    <div className="photo-gallery">
                      {t.portfolio.filter((p) => p.kind === 'photo').map((p) => (
                        <a key={p.id} href={`/talent/${t.slug}/media/${p.id}`} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/talent/${t.slug}/media/${p.id}`} alt={`${name} portfolio photo`} loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}
                  <p className="faint" style={{ margin: 0 }}>All photos and videos are the talent’s own work, checked by our team and watermarked.</p>
                </>
              )}
            </section>

            <ReportLink type="talent" id={t.id} label={name} text="🚩 Report this profile" />

            <section className="promise-grid">
              {PROMISES.map((p) => (
                <div key={p.text} className="promise">
                  <span aria-hidden>{p.icon}</span> {p.text}
                </div>
              ))}
            </section>
          </div>

          <aside id="book" className="booking-panel card stack interest-panel">
            <h3 style={{ margin: 0 }}>Book {name} for your event</h3>
            <p className="faint" style={{ margin: 0 }}>
              All bookings, payments and messages go through Elite Spaces. Our team checks availability and sends you a quote.
            </p>
            {me && !me.conductAccepted ? (
              <ConductGate returnTo={`/talent/${t.slug}#book`} />
            ) : (
              <InterestForm slug={t.slug} talentName={name} signedIn={Boolean(me)} defaultEventType={t.eventTypes[0]} policeVerified={t.policeVerified} />
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
