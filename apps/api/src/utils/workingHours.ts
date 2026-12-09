// "Within 6 working hours": adds working time to a moment, counting only our concierge hours (India time).
import { CONCIERGE_HOURS } from '@elite/shared';

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Adds `hours` of working time (CONCIERGE_HOURS, Asia/Kolkata) to `from`. Returns a UTC Date. */
export function addWorkingHours(from: Date, hours: number, cal: { openHour: number; closeHour: number; days: readonly number[] } = CONCIERGE_HOURS): Date {
  let t = from.getTime() + IST_OFFSET_MS; // work in "IST as if UTC"
  let remaining = hours * HOUR_MS;
  for (let guard = 0; guard < 400 && remaining > 0; guard++) {
    const dayStart = Math.floor(t / DAY_MS) * DAY_MS;
    const open = dayStart + cal.openHour * HOUR_MS;
    const close = dayStart + cal.closeHour * HOUR_MS;
    const weekday = new Date(dayStart).getUTCDay();
    if (!cal.days.includes(weekday) || t >= close) {
      t = dayStart + DAY_MS; // midnight of the next day; the next round moves it to that day's opening
      continue;
    }
    if (t < open) t = open;
    const use = Math.min(remaining, close - t);
    t += use;
    remaining -= use;
  }
  return new Date(t - IST_OFFSET_MS);
}
