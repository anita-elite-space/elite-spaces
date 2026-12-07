// Runs before each page request. If the short-lived access cookie has expired but the refresh
// cookie is present, get a new token pair from the API and set both cookies.
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSession, writeSession, type TokenPair } from './lib/session';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

/**
 * The API rotates refresh tokens and treats reuse of an old one as theft (it signs the user out
 * everywhere). A page load can trigger several parallel requests, so refreshes for the same token
 * are shared, and the result is remembered for a few seconds for requests that arrive just after.
 */
const inflight = new Map<string, { result: Promise<TokenPair | null>; until: number }>();

function refreshOnce(refreshToken: string): Promise<TokenPair | null> {
  const now = Date.now();
  for (const [k, v] of inflight) if (v.until < now) inflight.delete(k);
  const hit = inflight.get(refreshToken);
  if (hit) return hit.result;
  const result = fetch(`${API_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  })
    .then(async (r) => (r.ok ? ((await r.json()) as TokenPair) : null))
    .catch(() => null);
  inflight.set(refreshToken, { result, until: now + 15_000 });
  return result;
}

export async function proxy(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (request.cookies.has(ACCESS_COOKIE) || !refreshToken) return NextResponse.next();

  const tokens = await refreshOnce(refreshToken);
  if (!tokens) {
    const res = NextResponse.next();
    clearSession(res.cookies);
    return res;
  }
  // Make the new access token visible to this same request's Server Components...
  request.cookies.set(ACCESS_COOKIE, tokens.accessToken);
  const res = NextResponse.next({ request: { headers: request.headers } });
  // ...and store both new cookies in the browser.
  writeSession(res.cookies, tokens);
  return res;
}

export const config = {
  // Pages and server actions only; skip static files and images.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)'],
};
