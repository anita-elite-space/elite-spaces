// Reads the studio forms (details, hours, photos, equipment, rules) into API request bodies.
// Shared by the admin console and the owner dashboard, so both send exactly the same data.
import { ApiError } from './api';

const str = (f: FormData, key: string) => String(f.get(key) ?? '').trim();

/** City and area as typed (filled in from the pincode); any city. */
function cityAndArea(f: FormData) {
  const city = str(f, 'city');
  const locality = str(f, 'locality');
  if (!city || !locality) throw new ApiError(400, 'bad_area', 'Enter the city and area of the space');
  return { city, locality };
}

/** Cleaning time is mandatory: at least 15 minutes. */
function cleaningMinutes(f: FormData): number {
  const n = Number(str(f, 'bufferMinutes'));
  if (!Number.isInteger(n) || n < 15) throw new ApiError(400, 'bad_cleaning_time', 'Choose the cleaning time between bookings (at least 15 minutes)');
  return n;
}

/** The ticked activities (at least one). */
function activityList(f: FormData): string[] {
  const list = f.getAll('activities').map((v) => String(v));
  if (list.length === 0) throw new ApiError(400, 'activity_required', 'Tick at least one activity');
  return list;
}

function wholeNumber(f: FormData, key: string, message: string): number {
  const n = Number(str(f, key));
  if (!str(f, key) || !Number.isInteger(n) || n < 1) throw new ApiError(400, `bad_${key}`, message);
  return n;
}

/** Space details form (no prices: admins set those in "Customer prices by time"). */
export function studioDetails(f: FormData) {
  return {
    name: str(f, 'name'),
    description: str(f, 'description') || null,
    accessNote: str(f, 'accessNote') || null,
    activities: activityList(f),
    areaSqft: wholeNumber(f, 'areaSqft', 'Enter the carpet area of the space in sq ft'),
    capacity: wholeNumber(f, 'capacity', 'Enter how many people the space seats'),
    ...cityAndArea(f),
    address: str(f, 'address'),
    pincode: str(f, 'pincode') || null,
    ...(f.has('minBookingMinutes') ? { minBookingMinutes: Number(str(f, 'minBookingMinutes')) } : {}),
    bufferMinutes: cleaningMinutes(f),
    ...(f.get('acceptTerms') === 'yes' ? { acceptTerms: true as const } : {}),
    instantBook: f.get('instantBook') === 'on',
    ...(f.has('cancellationPolicy') ? { cancellationPolicy: str(f, 'cancellationPolicy') } : {}),
  };
}

/** One opening range per day; both empty = closed that day. */
export function openingHours(f: FormData) {
  const hours = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const open = str(f, `open_${weekday}`);
    const close = str(f, `close_${weekday}`);
    if (!open && !close) continue;
    if (!open || !close) throw new ApiError(400, 'bad_hours', 'Choose both an opening and a closing time, or leave both on Closed');
    hours.push({ weekday, open, close });
  }
  return hours;
}

export const lines = (f: FormData, key: string) =>
  str(f, key)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** One item per line: "Speaker x 2" or just "Mirror wall". */
export function equipmentList(f: FormData) {
  return lines(f, 'equipment').map((line) => {
    const m = /^(.*?)\s*[x×]\s*(\d{1,3})$/i.exec(line);
    return m ? { name: m[1], quantity: Number(m[2]) } : { name: line, quantity: 1 };
  });
}
