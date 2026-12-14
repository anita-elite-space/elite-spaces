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
  events: 'Events hall',
  other: 'Other',
};

export const STATUS_LABELS: Record<string, string> = {
  held: 'Waiting for payment',
  awaiting_owner: 'Waiting for space',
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
  pending_review: 'With BG team',
  bg_approved: 'Final approval',
  verified: 'Live',
  suspended: 'Suspended',
  closing: 'Closing',
  closed: 'Closed',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------------------------------------------------------------- talent search

export const TALENT_CATEGORY_LABELS: Record<string, string> = {
  choreographer: 'Choreographer',
  dancer: 'Dancer',
  singer: 'Singer',
  musician: 'Musician',
  dj: 'DJ',
  anchor: 'Anchor / Emcee',
  other: 'Other talent',
};

/** Reuses the activity colour classes (type-*) for each talent category. */
export const TALENT_CATEGORY_TONE: Record<string, string> = {
  choreographer: 'type-other',
  dancer: 'type-dance',
  singer: 'type-podcast',
  musician: 'type-music',
  dj: 'type-photo',
  anchor: 'type-workshop',
  other: 'type-fitness',
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  corporate: 'Corporate / office',
  wedding: 'Wedding / sangeet',
  private_party: 'Private party',
  film_shoot: 'Film / ad shoot',
  music_video: 'Music video',
  stage_show: 'Stage show',
  other: 'Something else',
};

export const ENQUIRY_STATUS_LABELS: Record<string, string> = { new: 'New', contacted: 'Contacted', closed: 'Closed', talent_declined: 'Talent declined (safety)' };
export const TALENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  verified: 'Verified',
  rejected: 'Rejected',
  changes_requested: 'Changes requested',
  suspended: 'Suspended',
  blocked: 'Blocked',
  closed: 'Closed (account deleted)',
};

export const TALENT_STATUS_TONE: Record<string, string> = {
  draft: '',
  submitted: 'badge-warn',
  under_review: 'badge-warn',
  verified: 'badge-ok',
  rejected: 'badge-bad',
  changes_requested: 'badge-warn',
  suspended: 'badge-bad',
  blocked: 'badge-bad',
  closed: '',
};

/** Verification badges (rules section 5). Basic is never shown to customers. */
export const BADGE_LABELS: Record<string, string> = { basic: 'Basic', id_verified: 'ID Verified', pro: 'Pro', elite: 'Elite' };
export const BADGE_HELP: Record<string, string> = {
  basic: 'Mobile and email verified. Not shown to customers.',
  id_verified: 'Government ID and live selfie match approved. Shown in search.',
  pro: 'ID Verified + audition approved + portfolio and social ownership checked.',
  elite: 'Pro + 2 verified client references + interview + 5 or more bookings rated 4.5+.',
};

/** Public name (rules section 3): stage name, or the first name. Never the surname. */
export const talentDisplayName = (t: { stageName: string | null; firstName: string }) => t.stageName ?? t.firstName;


// ---------------------------------------------------------------- Get Matched

export const MATCH_STATUS_LABELS: Record<string, { text: string; tone: string }> = {
  new: { text: 'Finding your matches', tone: 'badge-warn' },
  more_requested: { text: 'Finding more options', tone: 'badge-warn' },
  shortlisted: { text: 'Your shortlist is ready', tone: 'badge-ok' },
  picked: { text: 'Picked', tone: 'badge-ok' },
  cancelled: { text: 'Cancelled', tone: '' },
  closed: { text: 'Closed', tone: '' },
};

/** "Sat 14 Feb, 6:30 pm" from an ISO time (India time). */
export const istDayTime = (iso: string) => `${istDate(iso)}, ${istTime(iso)}`;

// ---------------------------------------------------------------- Gigs

export const GIG_STATUS_LABELS: Record<string, { text: string; tone: string }> = {
  draft: { text: 'Draft', tone: '' },
  open: { text: 'Open', tone: 'badge-ok' },
  closed: { text: 'Closed', tone: 'badge-warn' },
  filled: { text: 'Filled', tone: 'badge-ok' },
  cancelled: { text: 'Cancelled', tone: 'badge-bad' },
};

// ---------------------------------------------------------------- Safety

export const REPORT_CATEGORY_LABELS: Record<string, string> = {
  safety: 'Safety: harassment, threats or feeling unsafe',
  misconduct: 'Misconduct or unprofessional behaviour',
  fake_profile: 'Fake profile, or photos/videos that are not their own',
  off_platform: 'Sharing contact details or dealing outside Elite Spaces',
  payment_fraud: 'Payment problem or fraud',
  other: 'Something else',
};

export const INCIDENT_CATEGORY_SHORT: Record<string, string> = {
  safety: 'Safety', misconduct: 'Misconduct', fake_profile: 'Fake profile/content', off_platform: 'Off-platform contact',
  payment_fraud: 'Payment/fraud', other: 'Other',
};

/** Customer care chat topics. */
export const SUPPORT_TOPIC_LABELS: Record<string, string> = {
  booking: 'A booking',
  refund: 'Payment or refund',
  talent: 'Elite Talent',
  studio: 'Listing my space',
  account: 'My account',
  other: 'Something else',
};

/** "We reply every day, 9 am to 9 pm" from CONCIERGE_HOURS. */
export function supportHoursText(openHour: number, closeHour: number): string {
  const h = (n: number) => `${n % 12 === 0 ? 12 : n % 12} ${n < 12 ? 'am' : 'pm'}`;
  return `We reply every day, ${h(openHour)} to ${h(closeHour)}`;
}

/** "+919000000002" -> "+91 90000 00002" (easier to read). */
export const formatPhone = (phone: string) => {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
};

/** First name for greetings, or null when the person has not added a name yet. */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

/** Names of the owner's expected-rate slots. */
export const SLOT_LABELS: Record<import('@elite/shared').PriceSlot, { title: string; hint: string; unit: string }> = {
  morning: { title: 'Morning', hint: 'Opening to 12 pm', unit: 'per hour' },
  afternoon: { title: 'Afternoon', hint: '12 pm to 5 pm', unit: 'per hour' },
  evening: { title: 'Evening', hint: '5 pm to closing', unit: 'per hour' },
  weekend: { title: 'Weekend', hint: 'Saturday and Sunday, any time', unit: 'per hour' },
  half_day: { title: 'Half day', hint: '4 hours in one go', unit: 'per half day' },
  full_day: { title: 'Full day', hint: '8 hours in one go', unit: 'per full day' },
};


/** Damage claim statuses (admin wording). */
export const DAMAGE_STATUS_TEXT: Record<import('@elite/shared').DamageStatus, string> = {
  with_team: 'To screen', with_customer: 'Waiting for customer', accepted: 'Customer accepted', disputed: 'Customer disputed',
  rejected: 'Rejected', not_liable: 'Not liable', liable: 'Awaiting payment', paid: 'Settled',
};

