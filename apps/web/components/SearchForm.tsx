import { CITIES, SPACE_TYPES } from '@elite/shared';
import type { Locality } from '@elite/shared';
import { api } from '@/lib/api';
import { istToday, SPACE_TYPE_LABELS } from '@/lib/format';

/** Active areas in every city, managed by admins. Search still works (all areas) if the list cannot load. */
async function loadAreas(): Promise<Locality[]> {
  try {
    return (await api<{ items: Locality[] }>('/api/localities', { auth: false })).items;
  } catch {
    return [];
  }
}

const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** "Guests" choices: shows spaces that seat at least this many people. */
const GUEST_OPTIONS = [10, 25, 50, 100, 200, 500, 1000];

export interface SearchValues {
  city?: string;
  locality?: string;
  pincode?: string;
  type?: string;
  guests?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
}

/** Plain GET form: works without JavaScript and gives shareable search URLs. */
export async function SearchForm({ values = {} }: { values?: SearchValues }) {
  const areas = await loadAreas();
  return (
    <form action="/spaces" method="get" className="search-bar">
      {/* With one city (Pune for now) there is nothing to choose, so the field is hidden. */}
      {CITIES.length > 1 && (
        <div className="field">
          <label htmlFor="city">City</label>
          <select id="city" name="city" defaultValue={values.city ?? ''}>
            <option value="">All cities</option>
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="pincode">Pincode</label>
        <input id="pincode" name="pincode" inputMode="numeric" pattern="\d{6}" maxLength={6} defaultValue={values.pincode ?? ''} placeholder="411045" />
      </div>
      <div className="field">
        <label htmlFor="locality">Area</label>
        <select id="locality" name="locality" defaultValue={values.locality ?? ''}>
          <option value="">All areas</option>
          {CITIES.map((c) => {
            const inCity = areas.filter((a) => a.city === c && (!values.city || values.city === c));
            return inCity.length ? (
              <optgroup key={c} label={c}>
                {inCity.map((a) => (
                  <option key={`${c}-${a.name}`} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </div>
      <div className="field">
        <label htmlFor="type">Activity</label>
        <select id="type" name="type" defaultValue={values.type ?? ''}>
          <option value="">Any</option>
          {SPACE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SPACE_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="guests">Guests</label>
        <select id="guests" name="guests" defaultValue={values.guests ?? ''}>
          <option value="">Any</option>
          {GUEST_OPTIONS.map((g) => (
            <option key={g} value={g}>
              {g}+ people
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="date">Date</label>
        <input id="date" name="date" type="date" min={istToday()} defaultValue={values.date ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="startTime">From</label>
        <select id="startTime" name="startTime" defaultValue={values.startTime ?? ''}>
          <option value="">Any time</option>
          {times.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="endTime">To</label>
        <select id="endTime" name="endTime" defaultValue={values.endTime ?? ''}>
          <option value="">Any time</option>
          {[...times.slice(1), '24:00'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <button className="btn" type="submit">
        Search
      </button>
    </form>
  );
}
