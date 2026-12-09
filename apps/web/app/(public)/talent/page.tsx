import type { Metadata } from 'next';
import Link from 'next/link';
import { EVENT_TYPES, TALENT_CATEGORIES, type Paginated, type TalentSummary } from '@elite/shared';
import { api } from '@/lib/api';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS, TALENT_CATEGORY_TONE } from '@/lib/format';
import { TalentCard } from '@/components/TalentCard';

export const metadata: Metadata = {
  title: 'Find talent',
  description: 'Choreographers, dancers, singers, DJs and anchors for weddings, office events, shoots and shows.',
};

type Query = { q?: string; category?: string; eventType?: string };

const pick = <T extends string>(list: readonly T[], v?: string) => (v && (list as readonly string[]).includes(v) ? (v as T) : undefined);

export default async function TalentPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sp = await searchParams;
  const values = {
    q: sp.q?.trim().slice(0, 100) || undefined,
    category: pick(TALENT_CATEGORIES, sp.category),
    eventType: pick(EVENT_TYPES, sp.eventType),
  };
  const params = new URLSearchParams(Object.entries(values).filter((e): e is [string, string] => Boolean(e[1])));
  const result = await api<Paginated<TalentSummary>>(`/api/talent?${params}`, { auth: false }).catch(() => null);

  /** Link that keeps the other filters and toggles one. */
  const filterHref = (key: keyof typeof values, value?: string) => {
    const p = new URLSearchParams(params);
    if (value && values[key] !== value) p.set(key, value);
    else p.delete(key);
    const s = p.toString();
    return `/talent${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <section className="page-hero talent-hero">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="hero-glow g3" aria-hidden />
        <div className="container stack" style={{ gap: 18, position: 'relative' }}>
          <span className="eyebrow-x">🌟 Talent search</span>
          <h1 className="page-hero-title">
            Book the <span className="grad-text">talent</span> that makes your event.
          </h1>
          <p className="hero-sub">Verified choreographers, dancers, singers, DJs and anchors in Pune for weddings, office events, shoots and stage shows. We handle the booking, payment and coordination.</p>
          <form method="get" className="search-bar">
            <div className="field">
              <label htmlFor="q">Search</label>
              <input id="q" name="q" defaultValue={values.q ?? ''} placeholder="Stage name, style or language" />
            </div>
            <div className="field">
              <label htmlFor="category">Talent</label>
              <select id="category" name="category" defaultValue={values.category ?? ''}>
                <option value="">Everyone</option>
                {TALENT_CATEGORIES.map((c) => <option key={c} value={c}>{TALENT_CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="eventType">Event</label>
              <select id="eventType" name="eventType" defaultValue={values.eventType ?? ''}>
                <option value="">Any event</option>
                {EVENT_TYPES.map((e) => <option key={e} value={e}>{EVENT_TYPE_LABELS[e]}</option>)}
              </select>
            </div>
            <button className="btn" type="submit">Search</button>
          </form>
          <div className="row">
            <Link href="/talent/match" className="btn btn-white">🎯 Get Matched: we pick 3 for you</Link>
          </div>
          <p className="hero-sub" style={{ fontSize: '0.95rem' }}>
            Are you a performer? <Link href="/talent/join" style={{ color: '#fff', fontWeight: 700 }}>Join Elite Talent →</Link>
          </p>
        </div>
      </section>

      <div className="container section stack" style={{ gap: 22 }}>
        <div className="chips">
          {TALENT_CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Link key={c} href={filterHref('category', c)} className={`chip ${TALENT_CATEGORY_TONE[c]} ${values.category === c ? 'chip-on' : ''}`}>
              {TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}
            </Link>
          ))}
        </div>
        <div className="chips">
          {EVENT_TYPES.map((e) => (
            <Link key={e} href={filterHref('eventType', e)} className={`chip chip-event ${values.eventType === e ? 'chip-on' : ''}`}>
              {EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}
            </Link>
          ))}
        </div>

        {!result ? (
          <p className="alert alert-bad">Talent could not be loaded. Please try again.</p>
        ) : result.items.length === 0 ? (
          <div className="empty-state">
            <span aria-hidden>🎭</span>
            <p>No talent matches yet. Try another category, event or city.</p>
          </div>
        ) : (
          <>
            <p className="result-count">
              <strong>{result.items.length}</strong> profile{result.items.length === 1 ? '' : 's'}
            </p>
            <div className="grid">
              {result.items.map((t) => <TalentCard key={t.id} talent={t} />)}
            </div>
          </>
        )}
      </div>
    </>
  );
}
