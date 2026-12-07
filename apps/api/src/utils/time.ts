import { DISPLAY_TIME_ZONE, SLOT_MINUTES } from '@elite/shared';

export const IST = DISPLAY_TIME_ZONE;
export { SLOT_MINUTES };
export const formatIst = (d: Date) => d.toLocaleString('en-IN', { timeZone: IST });

/** India has no daylight saving, so Asia/Kolkata is always UTC+05:30. */
export const IST_OFFSET_MINUTES = 330;
const MINUTE = 60_000;

/** Validates a "YYYY-MM-DD" calendar date. */
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

/** UTC instant of a local (Asia/Kolkata) date + minutes after local midnight. */
export function istToUtc(date: string, minutesAfterMidnight = 0): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + (minutesAfterMidnight - IST_OFFSET_MINUTES) * MINUTE);
}

/** Local (Asia/Kolkata) date, weekday (0 = Sunday) and minutes after local midnight for a UTC instant. */
export function utcToIst(instant: Date): { date: string; weekday: number; minutes: number } {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MINUTES * MINUTE);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** Weekday (0 = Sunday) of a local date. */
export const weekdayOf = (date: string) => istToUtc(date, IST_OFFSET_MINUTES).getUTCDay();

/** "HH:MM" -> minutes after midnight (accepts "24:00"). */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export const minutesToHhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const addMinutes = (d: Date, minutes: number) => new Date(d.getTime() + minutes * MINUTE);
