// Login tokens are kept in httpOnly cookies: page JavaScript cannot read them.
// Only this app's server (Server Components, Server Actions, proxy.ts) touches them.
export const ACCESS_COOKIE = 'es_at';
export const REFRESH_COOKIE = 'es_rt';

const REFRESH_MAX_AGE = 30 * 24 * 60 * 60; // matches the API's 30-day refresh token

/** Expire the access cookie 30s before the token itself, so a present cookie always holds a usable token. */
const accessMaxAge = (expiresInSeconds: number) => Math.max(expiresInSeconds - 30, 30);

const base = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken?: string;
}

/** Minimal shape shared by next/headers cookies() and NextResponse.cookies. */
interface CookieWriter {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
  delete(name: string): unknown;
}

export function writeSession(jar: CookieWriter, t: TokenPair) {
  jar.set(ACCESS_COOKIE, t.accessToken, { ...base, maxAge: accessMaxAge(t.accessTokenExpiresIn) });
  if (t.refreshToken) jar.set(REFRESH_COOKIE, t.refreshToken, { ...base, maxAge: REFRESH_MAX_AGE });
}

export function clearSession(jar: CookieWriter) {
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}
