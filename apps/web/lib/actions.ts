'use server';
// Server Actions: called from forms and buttons in the browser, executed on this app's server.
// Next.js checks the request origin, which protects these from cross-site form posts (CSRF).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { CITIES, EVENT_TYPES, TALENT_AGREEMENT_VERSION, TALENT_CATEGORIES, type BookingView, type PaymentOrder, type PincodeLookup, type ShowcaseItem, type SpaceAvailability } from '@elite/shared';
import { api, ApiError } from './api';
import { rupeesToPaise } from './format';
import { clearSession, REFRESH_COOKIE, writeSession, type TokenPair } from './session';

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; code: string; message: string };

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, code: err.code, message: err.message };
    throw err;
  }
}

/** Only allow redirects back to our own pages (never to another site). */
const safeNext = (next: string | undefined) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/');

// ---------------------------------------------------------------- sign in / out

export async function requestOtpAction(phone: string) {
  return run(() => api<{ sent: boolean; expiresInSeconds: number; devCode?: string }>('/api/auth/otp/request', { method: 'POST', body: { phone }, auth: false }));
}

export async function verifyOtpAction(phone: string, code: string, next?: string): Promise<ActionResult<{ redirectTo: string }>> {
  const result = await run(() =>
    api<TokenPair & { user: { id: number; role: string; isNew: boolean; deletionCancelled?: boolean } }>('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone, code },
      auth: false,
    }),
  );
  if (!result.ok) return result;
  writeSession(await cookies(), result.data);
  // Signing in during the 14-day deletion grace period cancels the deletion: tell them on their account page.
  if (result.data.user.deletionCancelled) return { ok: true, data: { redirectTo: '/account?restored=1' } };
  return { ok: true, data: { redirectTo: safeNext(next) } };
}

export async function signOutAction() {
  const jar = await cookies();
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;
  if (refreshToken) await run(() => api('/api/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }));
  clearSession(jar);
  redirect('/');
}

// ---------------------------------------------------------------- booking

export async function getAvailabilityAction(spaceId: number, date: string) {
  return run(() => api<SpaceAvailability>(`/api/spaces/${spaceId}/availability?date=${encodeURIComponent(date)}`, { auth: false }));
}

export async function createHoldAction(spaceId: number, startsAt: string, durationMinutes: number, acceptDamageTerms: boolean) {
  return run(() => api<BookingView>('/api/bookings/hold', { method: 'POST', body: { spaceId, startsAt, durationMinutes, ...(acceptDamageTerms ? { acceptDamageTerms: true } : {}) } }));
}

// ---------------------------------------------------------------- rescheduling (customer)

export interface RescheduleOptions {
  date: string;
  window: { from: string; to: string };
  blocker: string | null;
  slots: { startsAt: string; endsAt: string }[];
}

export async function getRescheduleOptionsAction(bookingId: string, date: string) {
  return run(() => api<RescheduleOptions>(`/api/bookings/${encodeURIComponent(bookingId)}/reschedule-options?date=${encodeURIComponent(date)}`));
}

export async function rescheduleAction(bookingId: string, startsAt: string) {
  return run(() => api<{ status: 'moved' | 'pending' }>(`/api/bookings/${encodeURIComponent(bookingId)}/reschedule`, { method: 'POST', body: { startsAt } }));
}

/** Form action: withdraw a pending reschedule request. */
export async function cancelRescheduleFormAction(f: FormData) {
  const bookingId = String(f.get('bookingId') ?? '');
  const res = await run(() => api(`/api/bookings/${encodeURIComponent(bookingId)}/reschedule/cancel`, { method: 'POST' }));
  const msg = res.ok ? 'ok=' + encodeURIComponent('Reschedule request withdrawn. Your booking keeps its time.') : 'error=' + encodeURIComponent(res.message);
  redirect(`/bookings/${encodeURIComponent(bookingId)}?${msg}`);
}

/** Space form: the city and areas for a pincode (public lookup). */
export async function getPincodeAction(pincode: string) {
  return run(() => api<PincodeLookup>(`/api/localities/pincode/${encodeURIComponent(pincode)}`, { auth: false }));
}

export async function cancelHoldAction(bookingId: string) {
  return run(() => api<BookingView>(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: 'POST' }));
}

// ---------------------------------------------------------------- talent

export interface InterestInput {
  eventType: string;
  eventDate: string;
  eventTime: string;
  durationMinutes: number;
  city: string;
  venue?: string;
  guests?: number | null;
  involvesMinors?: boolean;
  budgetPaise?: number | null;
  message?: string;
}

/** "I'm interested" on a talent profile. The API requires a signed-in user. */
export async function expressInterestAction(slug: string, input: InterestInput) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { ok: false as const, code: 'talent_not_found', message: 'Profile not found' };
  return run(() =>
    api<{ id: number }>(`/api/talent/${slug}/interest`, {
      method: 'POST',
      body: {
        eventType: input.eventType,
        eventDate: input.eventDate,
        eventTime: input.eventTime,
        durationMinutes: input.durationMinutes,
        city: input.city,
        venue: input.venue?.trim() || null,
        guests: input.guests ?? null,
        involvesMinors: Boolean(input.involvesMinors),
        budgetPaise: input.budgetPaise ?? null,
        message: input.message?.trim() || null,
      },
    }),
  );
}

// ---------------------------------------------------------------- my talent profile (self-onboarding)

const field = (f: FormData, key: string) => String(f.get(key) ?? '').trim();
const back = (key: 'ok' | 'error', message: string) => `/me/talent?${key}=${encodeURIComponent(message)}`;

/** Runs an API call and returns to /me/talent with a message. redirect() must stay outside try/catch. */
async function talentStep(okMessage: string, fn: () => Promise<unknown>): Promise<never> {
  let target = back('ok', okMessage);
  try {
    await fn();
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = back('error', err.message);
  }
  redirect(target);
}

function myTalentFields(f: FormData) {
  const price = (key: string) => {
    const v = field(f, key);
    if (!v) return null;
    const p = rupeesToPaise(v);
    if (p === null) throw new ApiError(400, 'bad_price', 'Enter prices in rupees, like 15000');
    return p;
  };
  const num = (key: string) => (field(f, key) ? Number(field(f, key)) : null);
  return {
    legalName: field(f, 'legalName'),
    stageName: field(f, 'stageName') || null,
    firstName: field(f, 'firstName'),
    category: field(f, 'category'),
    city: field(f, 'city') || 'Pune',
    headline: field(f, 'headline'),
    bio: field(f, 'bio') || null,
    styles: field(f, 'styles') || null,
    languages: field(f, 'languages') || null,
    pastEvents: field(f, 'pastEvents') || null,
    experienceYears: num('experienceYears'),
    teamSize: num('teamSize') ?? 1,
    startingPricePaise: price('priceMin'),
    priceMaxPaise: price('priceMax'),
    eventTypes: f.getAll('eventTypes').map(String).filter((e) => (EVENT_TYPES as readonly string[]).includes(e)),
    travelCities: f.getAll('travelCities').map(String).filter((c) => (CITIES as readonly string[]).includes(c)),
    contactEmail: field(f, 'contactEmail') || null,
    resumeUrl: field(f, 'resumeUrl') || null,
  };
}

/** Creates the talent profile the first time, then updates it. */
export async function saveMyTalentAction(f: FormData) {
  const isNew = field(f, 'isNew') === '1';
  await talentStep(isNew ? 'Profile saved as a draft. Check it, then submit it for review.' : 'Profile saved', () =>
    api('/api/talent/me', { method: isNew ? 'POST' : 'PATCH', body: myTalentFields(f) }),
  );
}

export async function submitMyTalentAction(f: FormData) {
  await talentStep('Submitted! Our team reviews new talent within 48 hours.', () =>
    api('/api/talent/me/submit', {
      method: 'POST',
      body: { acceptAgreement: f.get('acceptAgreement') === 'on', agreementVersion: field(f, 'agreementVersion') || TALENT_AGREEMENT_VERSION },
    }),
  );
}

// ---------------------------------------------------------------- verification (Phase 3b): social media code

export async function getSocialCodeAction() {
  await talentStep('Here is your code. Add it to your Instagram or YouTube bio, then tell us your handle.', () =>
    api('/api/talent/me/social/code', { method: 'POST' }),
  );
}

export async function submitSocialAction(f: FormData) {
  await talentStep('Thanks! Our team will check that the code is in your bio.', () =>
    api('/api/talent/me/social', { method: 'POST', body: { platform: field(f, 'platform'), handle: field(f, 'handle') } }),
  );
}

// ---------------------------------------------------------------- portfolio (Phase 3a)

export async function deleteMyMediaAction(f: FormData) {
  const id = field(f, 'mediaId');
  if (!/^\d{1,15}$/.test(id)) redirect(back('error', 'Something went wrong. Please reload the page.'));
  await talentStep('Removed from your portfolio', () => api(`/api/talent/me/media/${id}`, { method: 'DELETE' }));
}

// ---------------------------------------------------------------- account: profile and deletion

const toAccount = (key: 'ok' | 'error', message: string) => `/account?${key}=${encodeURIComponent(message)}`;

export async function updateProfileAction(f: FormData) {
  let target = toAccount('ok', 'Profile saved');
  try {
    await api('/api/users/me', {
      method: 'PATCH',
      body: { name: field(f, 'name'), email: field(f, 'email'), language: field(f, 'language') || 'en' },
    });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = toAccount('error', err.message);
  }
  redirect(target);
}

/** Asks the API to delete the account (14-day grace period), then signs this browser out. */
export async function deleteAccountAction(f: FormData) {
  let target: string;
  try {
    const res = await api<{ deleteAfter: string }>('/api/users/me', { method: 'DELETE', body: { confirm: field(f, 'confirm') } });
    clearSession(await cookies());
    target = `/goodbye?until=${encodeURIComponent(res.deleteAfter)}`;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/account/delete?error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

// ---------------------------------------------------------------- Get Matched

const toMatches = (key: 'ok' | 'error', message: string) => `/me/matches?${key}=${encodeURIComponent(message)}`;

/** Sends the customer's event brief. */
export async function createMatchAction(f: FormData) {
  let target = toMatches('ok', 'Thanks! Our team is finding your best matches and will send a shortlist soon.');
  try {
    const money = (key: string) => {
      const v = field(f, key);
      if (!v) return null;
      const p = rupeesToPaise(v);
      if (p === null) throw new ApiError(400, 'bad_budget', 'Enter the budget in rupees, like 50000');
      return p;
    };
    const num = (key: string) => (field(f, key) ? Number(field(f, key)) : null);
    await api('/api/matches', {
      method: 'POST',
      body: {
        categories: f.getAll('categories').map(String).filter((c) => (TALENT_CATEGORIES as readonly string[]).includes(c)),
        eventType: field(f, 'eventType'),
        eventDate: field(f, 'eventDate'),
        eventTime: field(f, 'eventTime') || null,
        durationMinutes: num('durationMinutes'),
        city: field(f, 'city') || 'Pune',
        venue: field(f, 'venue') || null,
        guests: num('guests'),
        involvesMinors: f.get('involvesMinors') === 'on',
        budgetMinPaise: money('budgetMin'),
        budgetMaxPaise: money('budgetMax'),
        style: field(f, 'style') || null,
        mood: field(f, 'mood') || null,
        notes: field(f, 'notes') || null,
      },
    });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/talent/match?error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

async function matchStep(okMessage: string, fn: () => Promise<unknown>): Promise<never> {
  let target = toMatches('ok', okMessage);
  try {
    await fn();
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = toMatches('error', err.message);
  }
  redirect(target);
}

const matchId = (f: FormData) => {
  const id = field(f, 'matchId');
  if (!/^\d{1,15}$/.test(id)) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
  return id;
};

export async function pickMatchAction(f: FormData) {
  await matchStep('Great choice! Our team will check the details and call you with a quote.', () =>
    api(`/api/matches/${matchId(f)}/pick`, { method: 'POST', body: { talentId: Number(field(f, 'talentId')) } }),
  );
}

export async function moreMatchAction(f: FormData) {
  await matchStep('Got it. Our team will look for other options.', () =>
    api(`/api/matches/${matchId(f)}/more`, { method: 'POST', body: { comment: field(f, 'comment') } }),
  );
}

export async function cancelMatchAction(f: FormData) {
  await matchStep('Request cancelled', () => api(`/api/matches/${matchId(f)}/cancel`, { method: 'POST' }));
}

// ---------------------------------------------------------------- Open gigs board (talent)

const toGigs = (key: 'ok' | 'error', message: string, gigId?: string) =>
  `/me/gigs?${key}=${encodeURIComponent(message)}${gigId ? `#gig-${gigId}` : ''}`;

export async function applyGigAction(f: FormData) {
  const gigId = field(f, 'gigId');
  let target = toGigs('ok', 'Application sent. Our team will let you know if you are shortlisted.', gigId);
  try {
    if (!/^\d{1,15}$/.test(gigId)) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
    const price = rupeesToPaise(field(f, 'price'));
    if (price === null) throw new ApiError(400, 'bad_price', 'Enter your price in rupees, like 25000');
    await api(`/api/gigs/${gigId}/apply`, {
      method: 'POST',
      body: { pricePaise: price, message: field(f, 'message') || null, available: f.get('available') === 'on' },
    });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = toGigs('error', err.message, gigId);
  }
  redirect(target);
}

export async function withdrawGigAction(f: FormData) {
  const gigId = field(f, 'gigId');
  let target = toGigs('ok', 'Application withdrawn', gigId);
  try {
    if (!/^\d{1,15}$/.test(gigId)) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
    await api(`/api/gigs/${gigId}/withdraw`, { method: 'POST' });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = toGigs('error', err.message, gigId);
  }
  redirect(target);
}

// ---------------------------------------------------------------- Showcase feed

const validMediaId = (id: number) => Number.isSafeInteger(id) && id > 0;

export async function loadShowcaseAction(page: number, category?: string) {
  const p = Math.min(Math.max(Math.trunc(page) || 1, 1), 500);
  const c = category && (TALENT_CATEGORIES as readonly string[]).includes(category) ? category : undefined;
  return run(() => api<{ items: ShowcaseItem[]; hasMore: boolean }>(`/api/showcase?page=${p}${c ? `&category=${c}` : ''}`));
}

export async function setLikeAction(mediaId: number, on: boolean) {
  if (!validMediaId(mediaId)) return { ok: false as const, code: 'bad_id', message: 'Video not found' };
  return run(() => api<{ liked: boolean; likeCount: number }>(`/api/showcase/${mediaId}/like`, { method: on ? 'POST' : 'DELETE' }));
}

export async function setSaveAction(mediaId: number, on: boolean) {
  if (!validMediaId(mediaId)) return { ok: false as const, code: 'bad_id', message: 'Video not found' };
  return run(() => api<{ saved: boolean }>(`/api/showcase/${mediaId}/save`, { method: on ? 'POST' : 'DELETE' }));
}

// ---------------------------------------------------------------- Code of Conduct (rules section 21)

/** Accepts the Code of Conduct, then returns to the page the person was on. */
export async function acceptConductAction(f: FormData) {
  const returnTo = safeNext(field(f, 'returnTo'));
  if (f.get('accept') !== 'on') redirect(returnTo);
  let target = returnTo;
  try {
    await api('/api/users/me/conduct', { method: 'POST', body: { version: field(f, 'version') } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `${returnTo}${returnTo.includes('?') ? '&' : '?'}conduct_error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

// ---------------------------------------------------------------- talent safety basics

/** Up to 3 emergency contacts from the form rows (name_N, relation_N, phone_N); empty rows are skipped. */
function contactRows(f: FormData) {
  const rows: { name: string; relation: string; phone: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const name = field(f, `name_${i}`);
    const relation = field(f, `relation_${i}`);
    const phone = field(f, `phone_${i}`);
    if (name || relation || phone) rows.push({ name, relation, phone });
  }
  return rows;
}

export async function saveEmergencyContactsAction(f: FormData) {
  let target = '/me/talent?ok=' + encodeURIComponent('Emergency contacts saved') + '#safety';
  try {
    await api('/api/talent/me/emergency-contacts', { method: 'PUT', body: { contacts: contactRows(f) } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = '/me/talent?error=' + encodeURIComponent(err.message) + '#safety';
  }
  redirect(target);
}

export async function declineGigAction(f: FormData) {
  const gigId = field(f, 'gigId');
  let target = toGigs('ok', 'You declined this gig. No penalty, and our safety team will follow up with you.', gigId);
  try {
    if (!/^\d{1,15}$/.test(gigId)) throw new ApiError(400, 'bad_id', 'Something went wrong. Please reload the page.');
    await api(`/api/gigs/${gigId}/decline`, { method: 'POST', body: { reason: field(f, 'reason') } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = toGigs('error', err.message, gigId);
  }
  redirect(target);
}

// ---------------------------------------------------------------- customer care chat

export async function startSupportChatAction(f: FormData) {
  let target = '/me/support';
  try {
    const { id } = await api<{ id: number }>('/api/support/conversations', {
      method: 'POST',
      body: { topic: field(f, 'topic'), message: field(f, 'message') },
    });
    target = `/me/support/${id}`;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/me/support?error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

/** Called by the chat window (no page reload). */
export async function sendSupportMessageAction(conversationId: number, message: string): Promise<ActionResult<{ ok: true }>> {
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) return { ok: false, code: 'bad_id', message: 'Please reload the page.' };
  return run(() => api<{ ok: true }>(`/api/support/conversations/${conversationId}/messages`, { method: 'POST', body: { message } }));
}

// ---------------------------------------------------------------- payments

const validBookingId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** Opens checkout: the API creates (or reuses) the Razorpay order for my held booking. */
export async function createPaymentOrderAction(bookingId: string) {
  if (!validBookingId(bookingId)) return { ok: false as const, code: 'bad_id', message: 'Please reload the page.' };
  return run(() => api<PaymentOrder>('/api/payments/order', { method: 'POST', body: { bookingId } }));
}

/** Development only (no Razorpay keys): pays with the fake Razorpay through a signed test webhook. */
export async function simulatePaymentAction(bookingId: string) {
  if (!validBookingId(bookingId)) return { ok: false as const, code: 'bad_id', message: 'Please reload the page.' };
  return run(() => api<{ result: string }>('/api/payments/simulate', { method: 'POST', body: { bookingId } }));
}

/** Cancels a paid booking after the customer saw the refund amount (the API refuses if it changed). */
export async function cancelPaidBookingAction(f: FormData) {
  const bookingId = field(f, 'bookingId');
  const expected = Number(field(f, 'expectedRefundPaise'));
  if (!validBookingId(bookingId) || !Number.isSafeInteger(expected) || expected < 0) redirect('/bookings');
  let target = `/bookings/${bookingId}?ok=${encodeURIComponent(expected > 0 ? 'Booking cancelled. Your refund is on its way.' : 'Booking cancelled.')}`;
  try {
    await api(`/api/bookings/${bookingId}/cancel`, { method: 'POST', body: { expectedRefundPaise: expected } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/bookings/${bookingId}/cancel?error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

// ---------------------------------------------------------------- reviews

export async function createReviewAction(f: FormData) {
  const bookingId = field(f, 'bookingId');
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) redirect('/bookings');
  let target = `/bookings/${bookingId}?ok=${encodeURIComponent('Thank you for your review!')}`;
  try {
    await api('/api/reviews', { method: 'POST', body: { bookingId, rating: Number(field(f, 'rating')), comment: field(f, 'comment') || undefined } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/bookings/${bookingId}/review?error=${encodeURIComponent(err.message)}`;
  }
  redirect(target);
}

/** Development only (fake Razorpay): pay a damage payment link. */
export async function simulateDamagePayAction(f: FormData) {
  const claimId = field(f, 'claimId');
  const bookingId = field(f, 'bookingId');
  if (!/^\d{1,15}$/.test(claimId) || !/^[0-9a-f-]{36}$/.test(bookingId)) redirect('/bookings');
  let target = `/bookings/${bookingId}?ok=${encodeURIComponent('Payment received, thank you')}#damage`;
  try {
    await api(`/api/damage/${claimId}/simulate-pay`, { method: 'POST' });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    target = `/bookings/${bookingId}?error=${encodeURIComponent(err.message)}#damage`;
  }
  redirect(target);
}
