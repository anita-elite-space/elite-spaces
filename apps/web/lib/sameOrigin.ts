import type { NextRequest } from 'next/server';

/**
 * Route handlers (unlike Server Actions) get no automatic CSRF check, so a form post must come
 * from our own site: its Origin header must match the host it was sent to.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
