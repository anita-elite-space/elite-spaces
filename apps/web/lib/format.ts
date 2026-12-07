// Display helpers. Money arrives as integer paise; times arrive in UTC and are shown in India time.
const IST = 'Asia/Kolkata';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const rupees = (paise: number) => inr.format(paise / 100);

export const istTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' });

export const istDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });

export const istDateTime = (iso: string) => `${istDate(iso)}, ${istTime(iso)}`;

/** Today's date in India as "YYYY-MM-DD". */
export const istToday = (offsetDays = 0) =>
  new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

export const minutesLabel = (m: number) => (m % 60 === 0 ? `${m / 60} hr` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`);

export const SPACE_TYPE_LABELS: Record<string, string> = {
  dance: 'Dance',
  music: 'Music',
  podcast: 'Podcast',
  photo: 'Photo',
  fitness: 'Fitness',
  workshop: 'Workshop',
  other: 'Other',
};

export const SPACE_TYPE_EMOJI: Record<string, string> = {
  dance: '💃',
  music: '🎸',
  podcast: '🎙️',
  photo: '📸',
  fitness: '🏋️',
  workshop: '🛠️',
  other: '✨',
};

export const STATUS_LABELS: Record<string, string> = {
  held: 'Waiting for payment',
  awaiting_owner: 'Waiting for studio',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  no_show: 'No-show',
};

/**
 * "600" or "650.50" rupees -> paise as an integer, without floating-point maths.
 * Returns null for anything that is not a plain amount with at most 2 decimals.
 */
export function rupeesToPaise(input: string): number | null {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/,/g, ''));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Paise -> "600" or "650.50" for form inputs. */
export const paiseToRupeesInput = (paise: number) =>
  paise % 100 === 0 ? String(paise / 100) : `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;

export const SPACE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending_review: 'Waiting for review',
  verified: 'Live',
  suspended: 'Suspended',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
