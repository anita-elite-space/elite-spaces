// Customer pricing by time of day. Pure functions shared by the API (what we charge) and the website
// (the breakdown shown before paying), so both always agree. All money is integer paise.
//
// Rules (agreed 2026-12-12):
// - Weekdays: each 30-minute piece is charged at the rate of the slot it starts in:
//   morning before 12:00, afternoon 12:00-17:00, evening from 17:00 (India time).
// - Saturday and Sunday: the weekend rate all day.
// - A slot without its own price uses the studio's base price per hour.
// - Packages: from 4 hours the half-day price (+ the extra time hourly) may apply, from 8 hours the full-day price;
//   the customer always pays the cheapest of hourly, half day and full day.
import { AFTERNOON_STARTS_HOUR, EVENING_STARTS_HOUR, FULL_DAY_HOURS, HALF_DAY_HOURS, SLOT_MINUTES } from './constants';
import type { PriceSlot } from './types';

export type HourlySlot = 'morning' | 'afternoon' | 'evening' | 'weekend';

/** Customer prices set by Elite Spaces, per slot (hourly slots per hour; half_day/full_day per package). */
export type CustomerPrices = Partial<Record<PriceSlot, number>>;

export interface QuoteLine {
  label: string;
  minutes: number;
  amountPaise: number;
}

export interface Quote {
  amountPaise: number;
  lines: QuoteLine[];
  /** Which way was cheapest. */
  plan: 'hourly' | 'half_day' | 'full_day';
}

const SLOT_NAME: Record<HourlySlot, string> = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', weekend: 'weekend' };

/** The hourly slot a piece starting at `minutes` after local midnight belongs to. weekday: 0 = Sunday. */
export function slotAt(weekday: number, minutes: number): HourlySlot {
  if (weekday === 0 || weekday === 6) return 'weekend';
  if (minutes < AFTERNOON_STARTS_HOUR * 60) return 'morning';
  if (minutes < EVENING_STARTS_HOUR * 60) return 'afternoon';
  return 'evening';
}

/** Hourly rate for a slot, falling back to the base price. */
export const hourlyRate = (prices: CustomerPrices, basePerHourPaise: number, slot: HourlySlot) => prices[slot] ?? basePerHourPaise;

/** "1 hr", "30 min", "1 hr 30 min". */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** Hourly charge for local minutes [from, to) on a weekday, grouped by slot (in time order). */
function hourlyLines(prices: CustomerPrices, base: number, weekday: number, from: number, to: number): QuoteLine[] {
  const minutesBySlot = new Map<HourlySlot, number>();
  for (let t = from; t < to; t += SLOT_MINUTES) {
    const slot = slotAt(weekday, t);
    minutesBySlot.set(slot, (minutesBySlot.get(slot) ?? 0) + Math.min(SLOT_MINUTES, to - t));
  }
  return [...minutesBySlot].map(([slot, minutes]) => ({
    label: `${durationLabel(minutes)} ${SLOT_NAME[slot]}`,
    minutes,
    amountPaise: Math.round((hourlyRate(prices, base, slot) * minutes) / 60),
  }));
}

const total = (lines: QuoteLine[]) => lines.reduce((sum, l) => sum + l.amountPaise, 0);

/**
 * Price of a booking starting `startMinutes` after local midnight on `weekday` (0 = Sunday), lasting `durationMinutes`.
 * Returns the cheapest of hourly, half day (+ extra) and full day (+ extra).
 */
export function quoteBooking(
  prices: CustomerPrices,
  basePerHourPaise: number,
  weekday: number,
  startMinutes: number,
  durationMinutes: number,
): Quote {
  const end = startMinutes + durationMinutes;
  const hourly = hourlyLines(prices, basePerHourPaise, weekday, startMinutes, end);
  let best: Quote = { amountPaise: total(hourly), lines: hourly, plan: 'hourly' };

  const packages: { plan: 'half_day' | 'full_day'; hours: number; name: string }[] = [
    { plan: 'half_day', hours: HALF_DAY_HOURS, name: 'Half day' },
    { plan: 'full_day', hours: FULL_DAY_HOURS, name: 'Full day' },
  ];
  for (const p of packages) {
    const packagePrice = prices[p.plan];
    if (packagePrice === undefined || durationMinutes < p.hours * 60) continue;
    const lines: QuoteLine[] = [
      { label: `${p.name} (${p.hours} hr)`, minutes: p.hours * 60, amountPaise: packagePrice },
      ...hourlyLines(prices, basePerHourPaise, weekday, startMinutes + p.hours * 60, end).map((l) => ({ ...l, label: `${l.label} extra` })),
    ];
    const amount = total(lines);
    if (amount < best.amountPaise) best = { amountPaise: amount, lines, plan: p.plan };
  }
  return best;
}

/** Lowest hourly price a customer can find ("From Rs X / hour"). */
export function fromPricePerHour(prices: CustomerPrices, basePerHourPaise: number): number {
  const hourly = (['morning', 'afternoon', 'evening', 'weekend'] as const).map((s) => hourlyRate(prices, basePerHourPaise, s));
  return Math.min(...hourly);
}
