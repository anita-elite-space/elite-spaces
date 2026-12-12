'use client';
// Opening hours (one range per day, Monday first). Quick-fill buttons set every day at once;
// the form still posts open_<weekday> / close_<weekday>, and nothing is saved until "Save hours".
import { useState } from 'react';
import type { OpeningHours } from '@elite/shared';
import { WEEKDAYS } from '@/lib/format';

const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const closeTimes = [...times.slice(1), '24:00'];
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_SET = [1, 2, 3, 4, 5];
const WEEKEND_SET = [6, 0];

/** "09:30" -> "9:30 am", "24:00" -> "12:00 midnight". */
function label(t: string): string {
  if (t === '24:00') return '12:00 midnight';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

type Day = { open: string; close: string };
type Week = Record<number, Day>;

const CLOSED: Day = { open: '', close: '' };
const week = (fill: (d: number) => Day): Week => Object.fromEntries(DAYS.map((d) => [d, fill(d)]));

const PRESETS: { label: string; make: () => Week }[] = [
  { label: 'Every day 9 am – 9 pm', make: () => week(() => ({ open: '09:00', close: '21:00' })) },
  { label: 'Every day 7 am – 10 pm', make: () => week(() => ({ open: '07:00', close: '22:00' })) },
  { label: 'Mon–Sat 9 am – 9 pm, Sunday closed', make: () => week((d) => (d === 0 ? CLOSED : { open: '09:00', close: '21:00' })) },
  { label: 'Weekdays 9–9, weekends 10–6', make: () => week((d) => (WEEKEND_SET.includes(d) ? { open: '10:00', close: '18:00' } : { open: '09:00', close: '21:00' })) },
];

export function HoursFields({ hours }: { hours: OpeningHours[] }) {
  const splitDays = new Set(hours.map((h) => h.weekday)).size < hours.length;
  const [days, setDays] = useState<Week>(() => {
    const first = new Map<number, OpeningHours>();
    for (const h of hours) if (!first.has(h.weekday)) first.set(h.weekday, h);
    return week((d) => (first.has(d) ? { open: first.get(d)!.open, close: first.get(d)!.close } : CLOSED));
  });
  const [quick, setQuick] = useState<Day>({ open: '09:00', close: '21:00' });

  const setDay = (d: number, patch: Partial<Day>) => setDays((w) => ({ ...w, [d]: { ...w[d], ...patch } }));
  const applyTo = (set: number[]) => setDays((w) => ({ ...w, ...Object.fromEntries(set.map((d) => [d, { ...quick }])) }));
  const quickBad = quick.open !== '' && quick.close !== '' && quick.close <= quick.open;

  return (
    <div className="stack" style={{ gap: 14 }}>
      {splitDays && (
        <div className="alert alert-warn">Some days have more than one opening range. Saving here keeps only the first range of each day.</div>
      )}

      <div className="hours-quick">
        <span className="hours-quick-label">Quick fill</span>
        <div className="hours-presets">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" className="chip-btn" onClick={() => setDays(p.make())}>{p.label}</button>
          ))}
          <button type="button" className="chip-btn chip-btn-muted" onClick={() => setDays(week(() => CLOSED))}>Clear all</button>
        </div>
        <div className="hours-custom">
          <span className="faint">Or your own times:</span>
          <select value={quick.open} onChange={(e) => setQuick((q) => ({ ...q, open: e.target.value }))} aria-label="Opens at">
            {times.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </select>
          <span className="faint">to</span>
          <select value={quick.close} onChange={(e) => setQuick((q) => ({ ...q, close: e.target.value }))} aria-label="Closes at">
            {closeTimes.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </select>
          <span className="hours-apply">
            <button type="button" className="btn btn-ghost btn-small" disabled={quickBad} onClick={() => applyTo(DAYS)}>All days</button>
            <button type="button" className="btn btn-ghost btn-small" disabled={quickBad} onClick={() => applyTo(WEEKDAY_SET)}>Mon–Fri</button>
            <button type="button" className="btn btn-ghost btn-small" disabled={quickBad} onClick={() => applyTo(WEEKEND_SET)}>Sat–Sun</button>
          </span>
          {quickBad && <span className="hours-error">The closing time must be after the opening time.</span>}
        </div>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        {DAYS.map((d) => {
          const h = days[d];
          const bad = h.open !== '' && h.close !== '' && h.close <= h.open;
          const half = (h.open === '') !== (h.close === '');
          return (
            <div key={d} className="hours-row">
              <strong>{WEEKDAYS[d]}</strong>
              <select name={`open_${d}`} value={h.open} onChange={(e) => setDay(d, { open: e.target.value })} aria-label={`${WEEKDAYS[d]} opens`}>
                <option value="">Closed</option>
                {times.map((t) => <option key={t} value={t}>{label(t)}</option>)}
              </select>
              <span className="faint">to</span>
              <select name={`close_${d}`} value={h.close} onChange={(e) => setDay(d, { close: e.target.value })} aria-label={`${WEEKDAYS[d]} closes`}>
                <option value="">Closed</option>
                {closeTimes.map((t) => <option key={t} value={t}>{label(t)}</option>)}
              </select>
              {bad && <span className="hours-error">Closing must be after opening</span>}
              {half && <span className="hours-error">Choose both times, or Closed for both</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
