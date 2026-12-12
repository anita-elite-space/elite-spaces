// Streams a photo upload (multipart: space photos, report evidence) from the browser straight to the API with the visitor's login,
// then returns to the studio page with ?ok=... or ?error=... (shared by the owner and admin pages).
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from './api';
import { isSameOrigin } from './sameOrigin';
import { ACCESS_COOKIE } from './session';

export async function forwardPhotoUpload(
  request: NextRequest,
  apiPath: string,
  backPath: string,
  opts: { okMessage?: string; okPath?: string; hash?: string } = {},
) {
  const hash = opts.hash ?? '#photos';
  const back = (key: 'ok' | 'error', message: string) =>
    NextResponse.redirect(new URL(`${key === 'ok' && opts.okPath ? opts.okPath : backPath}?${key}=${encodeURIComponent(message)}${hash}`, request.url), 303);
  if (!isSameOrigin(request)) return new NextResponse('Forbidden', { status: 403 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL(`/signin?next=${encodeURIComponent(backPath)}`, request.url), 303);

  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    'content-type': request.headers.get('content-type') ?? '',
    accept: 'application/json',
  };
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) headers['x-forwarded-for'] = forwarded;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${apiPath}`, { method: 'POST', headers, body: request.body, duplex: 'half' } as RequestInit & { duplex: 'half' });
  } catch {
    return back('error', 'The upload could not be sent. Please try again.');
  }
  if (res.ok) return back('ok', opts.okMessage ?? 'Photos uploaded. Hidden location data was removed.');
  const data = (await res.json().catch(() => null)) as { message?: string; issues?: { message?: string }[] } | null;
  return back('error', data?.message ?? data?.issues?.[0]?.message ?? 'The upload failed. Please check the photos and try again.');
}
