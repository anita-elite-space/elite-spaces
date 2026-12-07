import type { OpeningHours } from '@elite/shared';
import { WEEKDAYS } from '@/lib/format';

const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const closeTimes = [...times.slice(1), '24:00'];

/** One opening range per day (Monday first). Leave both on "Closed" for a day off. */
export function HoursFields({ hours }: { hours: OpeningHours[] }) {
  const byDay = new Map<number, OpeningHours>();
  for (const h of hours) if (!byDay.has(h.weekday)) byDay.set(h.weekday, h);
  const splitDays = new Set(hours.map((h) => h.weekday)).size < hours.length;

  return (
    <div className="stack" style={{ gap: 8 }}>
      {splitDays && (
        <div className="alert alert-warn">Some days have more than one opening range. Saving here keeps only the first range of each day.</div>
      )}
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = byDay.get(d);
        return (
          <div key={d} className="hours-row">
            <strong>{WEEKDAYS[d]}</strong>
            <select name={`open_${d}`} defaultValue={h?.open ?? ''} aria-label={`${WEEKDAYS[d]} opens`}>
              <option value="">Closed</option>
              {times.map((t) => <option key={t}>{t}</option>)}
            </select>
            <span className="faint">to</span>
            <select name={`close_${d}`} defaultValue={h?.close ?? ''} aria-label={`${WEEKDAYS[d]} closes`}>
              <option value="">Closed</option>
              {closeTimes.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
        );
      })}
    </div>
  );
}
