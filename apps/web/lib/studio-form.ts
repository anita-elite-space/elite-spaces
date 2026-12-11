// Reads the studio forms (details, hours, photos, equipment, rules) into API request bodies.
// Shared by the admin console and the owner dashboard, so both send exactly the same data.
import { ApiError } from './api';
import { rupeesToPaise } from './format';

const str = (f: FormData, key: string) => String(f.get(key) ?? '').trim();

/** The studio form sends one "City::Area" value. */
function cityAndArea(f: FormData) {
  const [city, locality] = str(f, 'area').split('::');
  if (!city || !locality) throw new ApiError(400, 'bad_area', 'Choose a city and area');
  return { city, locality };
}

/** withPrice: admins set the price; the owner form has no price field (Elite Spaces sets it). */
export function studioDetails(f: FormData, { withPrice = true }: { withPrice?: boolean } = {}) {
  const price = withPrice ? rupeesToPaise(str(f, 'price')) : undefined;
  if (price === null) throw new ApiError(400, 'bad_price', 'Enter the price in rupees, like 600 or 650.50');
  const coord = (key: string) => {
    const v = str(f, key);
    if (!v) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ApiError(400, 'bad_coord', 'Latitude and longitude must be numbers, like 18.5590');
    return n;
  };
  return {
    name: str(f, 'name'),
    description: str(f, 'description') || null,
    spaceType: str(f, 'spaceType'),
    ...cityAndArea(f),
    address: str(f, 'address'),
    lat: coord('lat'),
    lng: coord('lng'),
    ...(price === undefined ? {} : { pricePerHourPaise: price }),
    minBookingMinutes: Number(str(f, 'minBookingMinutes')),
    bufferMinutes: Number(str(f, 'bufferMinutes')),
    instantBook: f.get('instantBook') === 'on',
    cancellationPolicy: str(f, 'cancellationPolicy'),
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
