import type { Metadata } from 'next';
import type { Paginated, SpaceSummary } from '@elite/shared';
import { api, ApiError } from '@/lib/api';
import { SearchForm, type SearchValues } from '@/components/SearchForm';
import { SpaceCard } from '@/components/SpaceCard';

export const metadata: Metadata = { title: 'Explore studios' };

const KEYS = ['locality', 'type', 'date', 'startTime', 'endTime', 'minPricePaise', 'maxPricePaise', 'page'] as const;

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
    <div className="container section stack" style={{ gap: 20 }}>
      <h1 style={{ margin: 0 }}>Explore studios</h1>
      <SearchForm values={values as SearchValues} />
      {note && <p className="alert alert-warn">{note}</p>}
      {error && <p className="alert alert-bad">{error}</p>}
      {result && (
        <>
          <p className="faint" style={{ margin: 0 }}>
            {result.items.length === 0
              ? 'No studios match. Try another area, activity or time.'
              : `${result.items.length} studio${result.items.length === 1 ? '' : 's'}${values.date ? ' free at that time' : ''}`}
          </p>
          <div className="grid">
            {result.items.map((s) => (
              <SpaceCard key={s.id} space={s} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
