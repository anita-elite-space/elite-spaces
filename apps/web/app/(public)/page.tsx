import Link from 'next/link';
import { SPACE_TYPES, type Paginated, type SpaceSummary } from '@elite/shared';
import { api } from '@/lib/api';
import { SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';
import { SearchForm } from '@/components/SearchForm';
import { SpaceCard } from '@/components/SpaceCard';
import { NotifyMe } from '@/components/NotifyMe';

const STEPS = [
  { type: 'dance', title: 'Find', text: 'Search studios by area, activity, date and time.' },
  { type: 'music', title: 'Hold', text: 'Pick a slot. We hold it for 10 minutes while you pay.' },
  { type: 'podcast', title: 'Create', text: 'Show up, set up and unleash your talent.' },
];

export default async function HomePage() {
  const featured = await api<Paginated<SpaceSummary>>('/api/spaces?pageSize=6', { auth: false }).catch(() => null);

  return (
    <>
      <section className="hero">
        <div className="container stack" style={{ gap: 20 }}>
          <span className="eyebrow">✨ Creative studios in Pune, by the hour</span>
          <h1>
            Find your space.
            <br />
            <span className="grad">Unleash your talent.</span>
          </h1>
          <p className="muted">Book dance, music, podcast, photo and fitness studios across Pune.</p>
          <SearchForm />
          <div className="chips">
            {SPACE_TYPES.filter((t) => t !== 'other').map((t) => (
              <Link key={t} href={`/spaces?type=${t}`} className={`chip type-${t}`}>
                {SPACE_TYPE_EMOJI[t]} {SPACE_TYPE_LABELS[t]}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="row" style={{ marginBottom: 16 }}>
            <h2 style={{ margin: 0 }}>Studios in Pune</h2>
            <span className="spacer" />
            <Link href="/spaces" className="btn btn-ghost btn-small">
              See all →
            </Link>
          </div>
          {!featured ? (
            <p className="alert alert-warn">Studios could not be loaded. Is the API running (npm run dev:api)?</p>
          ) : featured.items.length === 0 ? (
            <p className="muted">No studios are listed yet.</p>
          ) : (
            <div className="grid">
              {featured.items.map((s) => (
                <SpaceCard key={s.id} space={s} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2>How it works</h2>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className={`step type-${s.type}`}>
                <span className="num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p className="muted" style={{ margin: 0 }}>
                  {s.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2>More is on the way</h2>
          <div className="coming-soon">
            <NotifyMe title="🎓 Classes and workshops" text="Join dance, music and creator workshops run by studios near you." />
            <NotifyMe title="🤝 Talent network" text="Find collaborators, crew and industry requests." />
            <NotifyMe title="🎟️ Memberships" text="Regular at a studio? Monthly plans are coming." />
          </div>
        </div>
      </section>
    </>
  );
}
