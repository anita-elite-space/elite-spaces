import Link from 'next/link';
import { SHOWCASE_ENABLED, SPACE_TYPES, type Paginated, type SpaceSummary } from '@elite/shared';
import { api } from '@/lib/api';
import { SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';
import { SearchForm } from '@/components/SearchForm';
import { SpaceCard } from '@/components/SpaceCard';
import { NotifyMe } from '@/components/NotifyMe';
import { TalentCard } from '@/components/TalentCard';
import type { TalentSummary } from '@elite/shared';

const ACTIVITY_TEXT: Record<string, string> = {
  dance: 'Sprung floors and mirror walls',
  music: 'Jam rooms and rehearsal spaces',
  podcast: 'Mics, acoustics and cameras',
  photo: 'Backdrops, lights and cycloramas',
  fitness: 'Yoga, HIIT and personal training',
  workshop: 'Rooms for classes and meetups',
};

const CITY_CARDS = [{ city: 'Pune', icon: '🏰', text: 'Where Elite Spaces began', tone: 'city-pune' }];

const STEPS = [
  { icon: '🔎', title: 'Find', text: 'Search studios by area, activity, date and time. See live availability.' },
  { icon: '⏱️', title: 'Hold', text: 'Pick your slot. We hold it for 10 minutes so nobody else can grab it.' },
  { icon: '🎬', title: 'Create', text: 'Show up, set up and unleash your talent.' },
];

const PERKS = [
  { icon: '⚡', text: 'Live availability' },
  { icon: '⏱️', text: '10-minute slot hold' },
  { icon: '✅', text: 'Verified studios' },
  { icon: '📍', text: 'Now in Pune' },
];

export default async function HomePage() {
  const [featured, talent] = await Promise.all([
    api<Paginated<SpaceSummary>>('/api/spaces?pageSize=6', { auth: false }).catch(() => null),
    api<Paginated<TalentSummary>>('/api/talent?pageSize=4', { auth: false }).catch(() => null),
  ]);
  const activities = SPACE_TYPES.filter((t) => t !== 'other');

  return (
    <>
      {/* ------------------------------------------------------------ hero */}
      <section className="hero-x">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="hero-glow g3" aria-hidden />
        <div className="container hero-grid">
          <div className="stack hero-copy" style={{ gap: 22 }}>
            <span className="eyebrow-x">✨ Creative studios by the hour in Pune</span>
            <h1 className="hero-title">
              Find your space.
              <br />
              <span className="grad-text">Unleash your talent.</span>
            </h1>
            <p className="hero-sub">Dance floors, jam rooms, podcast booths and photo studios. Book the hour you need, in a few taps.</p>
            <ul className="perks">
              {PERKS.map((p) => (
                <li key={p.text}>
                  <span aria-hidden>{p.icon}</span> {p.text}
                </li>
              ))}
            </ul>
          </div>

          <div className="hero-collage" aria-hidden>
            {activities.slice(0, 6).map((t, i) => (
              <div key={t} className={`bubble type-${t} b${i + 1}`}>
                <span className="bubble-emoji">{SPACE_TYPE_EMOJI[t]}</span>
                <span className="bubble-label">{SPACE_TYPE_LABELS[t]}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="container hero-search">
          <SearchForm />
        </div>
      </section>

      {/* ------------------------------------------------------------ cities */}
      <section className="section-x" style={{ paddingBottom: 0 }}>
        <div className="container">
          <div className="section-head">
            <span className="kicker">Where we are</span>
            <h2>Now in Pune</h2>
          </div>
          <div className="city-grid">
            {CITY_CARDS.map((c) => (
              <Link key={c.city} href={`/spaces?city=${c.city}`} className={`city-card ${c.tone}`}>
                <span className="city-emoji" aria-hidden>{c.icon}</span>
                <strong>{c.city}</strong>
                <span className="city-text">{c.text}</span>
                <span className="activity-go" aria-hidden>→</span>
              </Link>
            ))}
            <div className="city-card city-soon">
              <span className="city-emoji" aria-hidden>🗺️</span>
              <strong>More cities coming soon</strong>
              <span className="city-text">We are starting in Pune and will grow from here.</span>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ activities */}
      <section className="section-x">
        <div className="container">
          <div className="section-head">
            <span className="kicker">Browse by activity</span>
            <h2>What are you creating today?</h2>
          </div>
          <div className="activity-grid">
            {activities.map((t) => (
              <Link key={t} href={`/spaces?type=${t}`} className={`activity-tile type-${t}`}>
                <span className="activity-emoji" aria-hidden>{SPACE_TYPE_EMOJI[t]}</span>
                <strong>{SPACE_TYPE_LABELS[t]}</strong>
                <span className="activity-text">{ACTIVITY_TEXT[t]}</span>
                <span className="activity-go" aria-hidden>→</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ studios */}
      <section className="section-x section-tint">
        <div className="container">
          <div className="section-head row">
            <div>
              <span className="kicker">Handpicked</span>
              <h2>Studios near you</h2>
            </div>
            <span className="spacer" />
            <Link href="/spaces" className="btn btn-ghost">
              See all studios →
            </Link>
          </div>
          {!featured ? (
            <p className="alert alert-warn">Studios could not be loaded. Is the API running (npm run dev:api)?</p>
          ) : featured.items.length === 0 ? (
            <div className="empty-state">
              <span aria-hidden>🏗️</span>
              <p>Studios are being added. Check back soon!</p>
            </div>
          ) : (
            <div className="grid">
              {featured.items.map((s) => (
                <SpaceCard key={s.id} space={s} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------ talent */}
      <section className="talent-band">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="container stack" style={{ gap: 24, position: 'relative' }}>
          <div className="section-head row" style={{ marginBottom: 0 }}>
            <div>
              <span className="kicker kicker-light">New · Talent search</span>
              <h2 style={{ color: '#fff' }}>Need a choreographer, singer or DJ?</h2>
              <p className="hero-sub" style={{ marginTop: 6 }}>Verified talent in Pune for weddings, office events, shoots and stage shows. Tap “I’m interested” and our team handles the rest.</p>
            </div>
            <span className="spacer" />
            <div className="row">
              <Link href="/talent/match" className="btn btn-white">🎯 Get Matched</Link>
              <Link href="/talent" className="btn btn-glass">Browse talent →</Link>
              {SHOWCASE_ENABLED && <Link href="/showcase" className="btn btn-glass">▶ Watch performances</Link>}
            </div>
          </div>
          {talent && talent.items.length > 0 ? (
            <div className="grid">
              {talent.items.map((t) => <TalentCard key={t.id} talent={t} />)}
            </div>
          ) : (
            <div className="talent-teaser">
              {['🕺 Choreographers', '💃 Dancers', '🎤 Singers', '🎹 Musicians', '🎧 DJs', '🎙️ Anchors'].map((x) => (
                <Link key={x} href="/talent" className="teaser-pill">{x}</Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------ how it works */}
      <section className="section-x">
        <div className="container">
          <div className="section-head center">
            <span className="kicker">How it works</span>
            <h2>Booked in three steps</h2>
          </div>
          <div className="steps-x">
            {STEPS.map((s, i) => (
              <div key={s.title} className="step-x">
                <span className="step-num">{String(i + 1).padStart(2, '0')}</span>
                <span className="step-icon" aria-hidden>{s.icon}</span>
                <h3>{s.title}</h3>
                <p className="muted">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ CTA band */}
      <section className="container">
        <div className="cta-band">
          <div>
            <h2>Your next session starts here.</h2>
            <p>Rehearsal, recording, shoot or workout. There is a studio near you.</p>
          </div>
          <Link href="/spaces" className="btn btn-white btn-big">
            Explore studios →
          </Link>
        </div>
      </section>

      {/* ------------------------------------------------------------ coming soon */}
      <section className="section-x">
        <div className="container">
          <div className="section-head">
            <span className="kicker">Coming soon</span>
            <h2>More is on the way</h2>
          </div>
          <div className="coming-soon">
            <NotifyMe title="🎓 Classes and workshops" text="Join dance, music and creator workshops run by studios near you." />
            <NotifyMe title="🎟️ Memberships" text="Regular at a studio? Monthly plans are coming." />
          </div>
        </div>
      </section>
    </>
  );
}
