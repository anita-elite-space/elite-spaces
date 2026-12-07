// Pure booking math. No database access here, so it is easy to unit test.
import { SLOT_MINUTES } from '@elite/shared';
import { commissionPaise } from './money';
import { addMinutes } from './time';

const SLOT_MS = SLOT_MINUTES * 60_000;

/** True if the instant falls exactly on a 30-minute boundary. (IST is UTC+5:30, so boundaries match in both.) */
export const isSlotAligned = (d: Date) => d.getTime() % SLOT_MS === 0;

/** Start time of every 30-minute slot in [start, start + minutes). */
export function slotStarts(start: Date, minutes: number): Date[] {
  const count = Math.ceil(minutes / SLOT_MINUTES);
  return Array.from({ length: count }, (_, i) => addMinutes(start, i * SLOT_MINUTES));
}

/** Buffer after a booking, rounded up to whole slots. */
export const bufferSlotMinutes = (bufferMinutes: number) => Math.ceil(bufferMinutes / SLOT_MINUTES) * SLOT_MINUTES;

/**
 * Slots a booking occupies in booking_slots: the booked time plus the space's buffer after it.
 * Buffer only after (not before) is enough: a later booking's start collides with this buffer,
 * and an earlier booking's own buffer collides with this start.
 */
export const occupiedSlots = (start: Date, durationMinutes: number, bufferMinutes: number) =>
  slotStarts(start, durationMinutes + bufferSlotMinutes(bufferMinutes));

/** Price in integer paise for a duration at an hourly rate (rounded to the nearest paisa). */
export function priceForDuration(pricePerHourPaise: number, durationMinutes: number): number {
  if (!Number.isInteger(pricePerHourPaise) || !Number.isInteger(durationMinutes)) {
    throw new Error('price and duration must be integers');
  }
  return Math.round((pricePerHourPaise * durationMinutes) / 60);
}

export function bookingAmounts(pricePerHourPaise: number, durationMinutes: number, commissionPercent: number) {
  const amountPaise = priceForDuration(pricePerHourPaise, durationMinutes);
  return { amountPaise, commissionPaise: commissionPaise(amountPaise, commissionPercent) };
}
