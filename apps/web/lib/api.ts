// Server-side API client. Runs only on this app's server, never in the browser.
import { cookies, headers } from 'next/headers';
import { ACCESS_COOKIE } from './session';

export const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Send the signed-in user's access token (default true when one exists). */
  auth?: boolean;
}

/**
 * Calls the Elite Spaces API. Throws ApiError with the API's error code and a
 * human-readable message (e.g. 409 slot_taken).
 */
export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const h: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) h['content-type'] = 'application/json';
  if (opts.auth !== false) {
    const token = (await cookies()).get(ACCESS_COOKIE)?.value;
    if (token) h.authorization = `Bearer ${token}`;
  }
  // Pass the visitor's IP along so the API's per-IP rate limits see real users, not this server.
  const forwarded = (await headers()).get('x-forwarded-for');
  if (forwarded) h['x-forwarded-for'] = forwarded;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? 'GET',
      headers: h,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(503, 'api_unreachable', 'The service is not reachable right now. Please try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message ?? (data?.error === 'validation' ? validationMessage(data.issues) : 'Something went wrong.');
    throw new ApiError(res.status, data?.error ?? 'error', message);
  }
  return data as T;
}

/** First validation problem in plain words, e.g. "Check address: String must contain at least 5 character(s)". */
function validationMessage(issues: unknown): string {
  const first = Array.isArray(issues) ? (issues[0] as { path?: unknown[]; message?: string } | undefined) : undefined;
  if (!first?.message) return 'Please check the details and try again.';
  const field = (first.path ?? []).filter((p) => typeof p === 'string').join(' ');
  return field ? `Check ${field}: ${first.message}` : first.message;
}

export interface Me {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  role: 'renter' | 'owner' | 'admin';
  language: 'en' | 'hi' | 'mr';
  ageConfirmedAt: string | null;
  conductAccepted: boolean;
}

/** Current user, or null when signed out (or the session ended). */
export async function getMe() {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  try {
    return await api<Me>('/api/users/me');
  } catch {
    return null;
  }
}
