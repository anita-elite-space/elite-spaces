import type { Metadata } from 'next';
import Link from 'next/link';
import { SPACE_TYPES, type Paginated, type SpaceSummary } from '@elite/shared';
import { SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';
import { api, ApiError } from '@/lib/api';
import { SearchForm, type SearchValues } from '@/components/SearchForm';
import { SpaceCard } from '@/components/SpaceCard';

export const metadata: Metadata = { title: 'Explore studios' };

const KEYS = ['city', 'locality', 'type', 'date', 'startTime', 'endTime', 'minPricePaise', 'maxPricePaise', 'page'] as const;

export default async function SpacesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  // Keep only known, non-empty filters (an empty form field arrives as "").
  const values: Record<string, string> = {};
  for (const k of KEYS) {
    const v = raw[k];
    if (typeof v === 'string' && v.trim() !== '') values[k] = v.trim();
  }
  // A time filter needs date + from + to; drop a partial one instead of failing.
  const timeParts = [values.date, values.startTime, values.endTime].filter(Boolean).length;
  let note: string | null = null;
  if (timeParts > 0 && timeParts < 3) {
    note = 'To filter by time, choose a date and both From and To. Showing all times for now.';
    delete values.date;
    delete values.startTime;
    delete values.endTime;
  }

  let result: Paginated<SpaceSummary> | null = null;
  let error: string | null = null;
  try {
    result = await api<Paginated<SpaceSummary>>(`/api/spaces?${new URLSearchParams(values)}`, { auth: false });
  } catch (e) {
    error = e instanceof ApiError && e.status === 400 ? 'Some filters are not valid. Please adjust them.' : 'Studios could not be loaded.';
  }

  return (
    <>
    <section className="page-hero">
      <div className="hero-glow g1" aria-hidden />
      <div className="hero-glow g2" aria-hidden />
      <div className="container stack" style={{ gap: 18, position: 'relative' }}>
        <span className="eyebrow-x">🔎 Explore</span>
        <h1 className="page-hero-title">
          Studios in <span className="grad-text">{values.city ?? 'Pune'}</span>
        </h1>
        <SearchForm values={values as SearchValues} />
      </div>
    </section>
    <div className="container section stack" style={{ gap: 20 }}>
      {note && <p className="alert alert-warn">{note}</p>}
      {error && <p className="alert alert-bad">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <nav className="chips" aria-label="Activity">
          <Link href="/spaces" className={`chip chip-event ${!values.type ? 'chip-on' : ''}`}>✨ All</Link>
          {SPACE_TYPES.filter((t) => t !== 'other').map((t) => (
            <Link key={t} href={`/spaces?${new URLSearchParams({ ...values, type: t })}`} className={`chip type-${t} ${values.type === t ? 'chip-on' : ''}`}>
              {SPACE_TYPE_EMOJI[t]} {SPACE_TYPE_LABELS[t]}
            </Link>
          ))}
        </nav>
        <div className="spacer" />
        {Object.keys(values).length > 0 && <Link href="/spaces" className="linklike">Clear filters</Link>}
      </div>
      {result && (
        <>
          {result.items.length === 0 ? (
            <div className="empty-state">
              <span aria-hidden>🔍</span>
              <p>No studios match. Try another area, activity or time.</p>
              <Link href="/spaces" className="btn btn-ghost">Clear filters</Link>
            </div>
          ) : (
            <p className="result-count">
              <strong>{result.items.length}</strong> studio{result.items.length === 1 ? '' : 's'}
              {values.date ? ' free at that time' : ''}
            </p>
          )}
          <div className="grid">
            {result.items.map((s) => (
              <SpaceCard key={s.id} space={s} />
            ))}
          </div>
        </>
      )}
    </div>
    </>
  );
}
