'use server';
// Server Actions: called from forms and buttons in the browser, executed on this app's server.
// Next.js checks the request origin, which protects these from cross-site form posts (CSRF).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { BookingView, SpaceAvailability } from '@elite/shared';
import { api, ApiError } from './api';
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
  return run(() => api<{ sent: boolean; expiresInSeconds: number }>('/api/auth/otp/request', { method: 'POST', body: { phone }, auth: false }));
}

export async function verifyOtpAction(phone: string, code: string, next?: string): Promise<ActionResult<{ redirectTo: string }>> {
  const result = await run(() =>
    api<TokenPair & { user: { id: number; role: string; isNew: boolean } }>('/api/auth/otp/verify', {
      method: 'POST',
      body: { phone, code },
      auth: false,
    }),
  );
  if (!result.ok) return result;
  writeSession(await cookies(), result.data);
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

export async function createHoldAction(spaceId: number, startsAt: string, durationMinutes: number) {
  return run(() => api<BookingView>('/api/bookings/hold', { method: 'POST', body: { spaceId, startsAt, durationMinutes } }));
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
        budgetPaise: input.budgetPaise ?? null,
        message: input.message?.trim() || null,
      },
    }),
  );
}
