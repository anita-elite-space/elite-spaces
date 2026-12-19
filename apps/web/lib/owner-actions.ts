'use server';
// Owner dashboard form actions. The API checks on every request that the studio or booking belongs to
// the signed-in owner; these actions only send the form and come back with ?ok=... or ?error=...
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PRICE_SLOTS, type OwnerSpace } from '@elite/shared';
import { rupeesToPaise } from './format';
import { api, ApiError } from './api';
import { writeSession, type TokenPair } from './session';
import { equipmentList, lines, openingHours, studioDetails } from './studio-form';

const str = (f: FormData, key: string) => String(f.get(key) ?? '').trim();

function numericId(f: FormData, key = 'id'): number {
  const n = Number(str(f, key));
  if (!Number.isSafeInteger(n) || n <= 0) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
  return n;
}

function bookingId(f: FormData): string {
  const v = str(f, 'bookingId');
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
  return v;
}

/** Only our own pages, never another site. */
const back = (f: FormData, fallback: string) => {
  const v = str(f, 'back');
  return v.startsWith('/owner') && !v.startsWith('//') ? v : fallback;
};

/** Where to go after a successful save in the step-by-step form (only our own owner pages). */
const nextStep = (f: FormData): string | undefined => {
  const v = str(f, 'next');
  return v.startsWith('/owner/studios/') && !v.startsWith('//') ? v : undefined;
};
/** finish() with the step form's "back" (on error) and "next" (on success) when they are sent. */
const goTo = (f: FormData, fallback: string) => {
  const next = nextStep(f);
  return { back: back(f, fallback), next: next ? () => next : undefined };
};

const withMessage = (target: string, key: 'ok' | 'error', message: string) => {
  const [path, hash] = target.split('#');
  const clean = path.replace(/([?&])(ok|error)=[^&]*/g, '$1').replace(/[?&]+$/, '').replace('?&', '?');
  return `${clean}${clean.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}${hash ? `#${hash}` : ''}`;
};

/** Runs an API call, then returns to the page with a success or error message. */
async function finish<T>(target: string, okMessage: string, fn: () => Promise<T>, onOk?: (result: T) => string): Promise<never> {
  let to: string;
  try {
    const result = await fn();
    to = withMessage(onOk ? onOk(result) : target, 'ok', okMessage);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    to = withMessage(target, 'error', err.message);
  }
  redirect(to);
}

// ---------------------------------------------------------------- becoming an owner

/** "List your space": the account becomes an owner account (studios still need admin approval to go live). */
export async function becomeOwnerAction(f: FormData) {
  let to = '/owner?ok=' + encodeURIComponent('Welcome! Add your first space to get started.');
  try {
    const tokens = await api<TokenPair>('/api/owner/onboard', { method: 'POST', body: { name: str(f, 'name') } });
    // The new access token carries the owner role.
    writeSession(await cookies(), tokens);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    to = '/owner?error=' + encodeURIComponent(err.message);
  }
  redirect(to);
}

// ---------------------------------------------------------------- studios

export async function createOwnerStudioAction(f: FormData) {
  await finish(
    '/owner/studios/new',
    'Saved as a draft. Next: opening hours.',
    () => api<OwnerSpace>('/api/owner/spaces', { method: 'POST', body: studioDetails(f) }),
    (space) => `/owner/studios/${space.id}/step/2`,
  );
}

export async function updateOwnerStudioAction(f: FormData) {
  const spaceId = numericId(f);
  const to = goTo(f, `/owner/studios/${spaceId}#details`);
  await finish(to.back, 'Details saved', () => api(`/api/owner/spaces/${spaceId}`, { method: 'PATCH', body: studioDetails(f) }), to.next);
}

export async function saveOwnerHoursAction(f: FormData) {
  const spaceId = numericId(f);
  const to = goTo(f, `/owner/studios/${spaceId}#hours`);
  await finish(to.back, 'Opening hours saved', () => api(`/api/owner/spaces/${spaceId}/hours`, { method: 'PUT', body: { hours: openingHours(f) } }), to.next);
}

export async function saveOwnerEquipmentAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(`/owner/studios/${spaceId}#equipment`, 'Equipment saved', () =>
    api(`/api/owner/spaces/${spaceId}/equipment`, { method: 'PUT', body: { equipment: equipmentList(f) } }),
  );
}

/** "Your expected rates": rate_<slot> in rupees, disc_<slot> in percent. Empty rows are left out. */
export async function saveOwnerRatesAction(f: FormData) {
  const spaceId = numericId(f);
  const rates = PRICE_SLOTS.flatMap((slot) => {
    const raw = str(f, `rate_${slot}`);
    if (!raw) return [];
    const paise = rupeesToPaise(raw);
    if (paise === null) throw new ApiError(400, 'bad_rate', `Check the ${slot.replace('_', ' ')} rate`);
    return [{ slot, expectedPaise: paise, maxDiscountPercent: Number(str(f, `disc_${slot}`) || 0) }];
  });
  const to = goTo(f, `/owner/studios/${spaceId}#rates`);
  await finish(to.back, 'Expected rates saved', () =>
    api(`/api/owner/spaces/${spaceId}/rates`, { method: 'PUT', body: { rates, acceptPricingTerms: f.get('acceptPricingTerms') === 'yes' } }),
  to.next);
}

/** Step 5 of the space form: equipment and house rules saved together. */
export async function saveOwnerEquipmentRulesAction(f: FormData) {
  const spaceId = numericId(f);
  const to = goTo(f, `/owner/studios/${spaceId}#equipment`);
  await finish(to.back, 'Equipment and house rules saved', async () => {
    await api(`/api/owner/spaces/${spaceId}/equipment`, { method: 'PUT', body: { equipment: equipmentList(f) } });
    await api(`/api/owner/spaces/${spaceId}/rules`, { method: 'PUT', body: { rules: lines(f, 'rules') } });
  }, to.next);
}

export async function saveOwnerRulesAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(`/owner/studios/${spaceId}#rules`, 'House rules saved', () =>
    api(`/api/owner/spaces/${spaceId}/rules`, { method: 'PUT', body: { rules: lines(f, 'rules') } }),
  );
}

export async function submitOwnerStudioAction(f: FormData) {
  const spaceId = numericId(f);
  const note = str(f, 'note');
  const body = { ...(note ? { note } : {}), ...(f.get('declaration') === 'yes' ? { declaration: true } : {}) };
  await finish(back(f, `/owner/studios/${spaceId}`), 'Sent for review. Our team checks new spaces within 2 working days.', () =>
    api(`/api/owner/spaces/${spaceId}/submit`, { method: 'POST', body }),
  () => `/owner/studios/${spaceId}`);
}

/** A note to our team about a space (e.g. a reply to "please change..."), without re-sending it. */
export async function addOwnerSpaceNoteAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(back(f, `/owner/studios/${spaceId}#review-history`), 'Note sent to our team', () =>
    api(`/api/owner/spaces/${spaceId}/notes`, { method: 'POST', body: { note: str(f, 'note') } }),
  );
}

// ---------------------------------------------------------------- calendar blocks

/** "2026-12-20" + "14:30" in India time → UTC ISO. */
function istToIso(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new ApiError(400, 'bad_time', 'Choose a date and times');
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}

export async function addBlockAction(f: FormData) {
  const spaceId = numericId(f, 'spaceId');
  const date = str(f, 'date');
  await finish(back(f, '/owner/calendar'), 'Time blocked', () =>
    api(`/api/owner/spaces/${spaceId}/blocks`, {
      method: 'POST',
      body: { startsAt: istToIso(date, str(f, 'from')), endsAt: istToIso(date, str(f, 'to')), reason: str(f, 'reason') || undefined },
    }),
  );
}

export async function removeBlockAction(f: FormData) {
  const spaceId = numericId(f, 'spaceId');
  const blockId = numericId(f, 'blockId');
  await finish(back(f, '/owner/calendar'), 'Block removed', () =>
    api(`/api/owner/spaces/${spaceId}/blocks/${blockId}`, { method: 'DELETE' }),
  );
}

// ---------------------------------------------------------------- booking requests

export async function approveBookingAction(f: FormData) {
  const idValue = bookingId(f);
  await finish(back(f, '/owner/bookings'), 'Booking approved. The customer will see it as confirmed.', () =>
    api(`/api/owner/bookings/${idValue}/approve`, { method: 'POST' }),
  );
}

export async function declineBookingAction(f: FormData) {
  const idValue = bookingId(f);
  await finish(back(f, '/owner/bookings'), 'Request declined. The customer gets a full refund.', () =>
    api(`/api/owner/bookings/${idValue}/decline`, { method: 'POST', body: { reason: str(f, 'reason') } }),
  );
}

/** A customer's reschedule request (spaces where the owner approves). */
export async function approveRescheduleAction(f: FormData) {
  const requestId = Number(str(f, 'requestId'));
  await finish(back(f, '/owner/bookings'), 'New time approved. The booking has moved.', () =>
    api(`/api/owner/reschedules/${requestId}/approve`, { method: 'POST' }),
  );
}

export async function declineRescheduleAction(f: FormData) {
  const requestId = Number(str(f, 'requestId'));
  const reason = str(f, 'reason');
  await finish(back(f, '/owner/bookings'), 'Reschedule declined. The booking keeps its time.', () =>
    api(`/api/owner/reschedules/${requestId}/decline`, { method: 'POST', body: reason ? { reason } : {} }),
  );
}

// ---------------------------------------------------------------- photos

/** "12,7,9" → [12, 7, 9] (the new order; first = cover). */
function photoIds(f: FormData): number[] {
  const ids = str(f, 'ids').split(',').map(Number);
  if (ids.length === 0 || !ids.every((n) => Number.isSafeInteger(n) && n > 0)) throw new ApiError(400, 'bad_id', 'Please reload the page.');
  return ids;
}

export async function orderOwnerPhotosAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(back(f, `/owner/studios/${spaceId}#photos`), 'Photo order saved', () =>
    api(`/api/owner/spaces/${spaceId}/photos/order`, { method: 'PUT', body: { ids: photoIds(f) } }),
  );
}

export async function deleteOwnerPhotoAction(f: FormData) {
  const spaceId = numericId(f);
  const photoId = numericId(f, 'photoId');
  await finish(back(f, `/owner/studios/${spaceId}#photos`), 'Photo deleted', () =>
    api(`/api/owner/spaces/${spaceId}/photos/${photoId}`, { method: 'DELETE' }),
  );
}

// ---------------------------------------------------------------- close or delete a space

/** Ask to close a space for good (sold / no longer renting). */
export async function closeOwnerSpaceAction(f: FormData) {
  const spaceId = numericId(f);
  if (f.get('confirm') !== 'yes') redirect(`/owner/close/${spaceId}?error=${encodeURIComponent('Please tick the box to confirm.')}`);
  const note = str(f, 'note');
  await finish(`/owner/close/${spaceId}`, 'Closure requested. The space is hidden from search; our team will confirm.', () =>
    api(`/api/owner/spaces/${spaceId}/close`, { method: 'POST', body: { reason: str(f, 'reason'), ...(note ? { note } : {}) } }),
  );
}

export async function cancelCloseOwnerSpaceAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(`/owner/close/${spaceId}`, 'Closure request cancelled', () =>
    api(`/api/owner/spaces/${spaceId}/close/cancel`, { method: 'POST' }),
  );
}

/** Delete a draft space (never live). */
export async function deleteOwnerSpaceAction(f: FormData) {
  const spaceId = numericId(f);
  if (f.get('confirm') !== 'yes') redirect(`/owner/studios/${spaceId}?error=${encodeURIComponent('Please tick the box to confirm.')}#delete`);
  await finish(`/owner/studios/${spaceId}#delete`, 'Space deleted', () => api(`/api/owner/spaces/${spaceId}`, { method: 'DELETE' }), () => '/owner/studios');
}

/** Sends the owner & property documents to our verification team. */
export async function submitPropertyVerificationAction(f: FormData) {
  const spaceId = numericId(f);
  await finish(`/owner/studios/${spaceId}#verification`, 'Sent to our verification team. We will contact you to plan the site visit.', () =>
    api(`/api/owner/spaces/${spaceId}/verification/submit`, { method: 'POST', body: f.get('declaration') === 'yes' ? { declaration: true } : {} }),
  );
}
