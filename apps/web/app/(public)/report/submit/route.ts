// Receives the report form (with optional evidence images) and streams it to the API with the user's token.
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE } from '@/lib/session';
import { API_URL } from '@/lib/api';
import { isSameOrigin } from '@/lib/sameOrigin';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse('Forbidden', { status: 403 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL('/signin?next=/report', request.url), 303);

  // On error, go back to the same report form (the Referer, only if it is our own /report page).
  const referer = request.headers.get('referer');
  let formUrl = new URL('/report', request.url);
  try {
    const r = referer ? new URL(referer) : null;
    if (r && r.host === formUrl.host && r.pathname === '/report') formUrl = r;
  } catch {
    // keep the generic form
  }
  const back = (message: string) => {
    formUrl.searchParams.set('error', message);
    return NextResponse.redirect(formUrl, 303);
  };
  const res = await fetch(`${API_URL}/api/reports`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': request.headers.get('content-type') ?? '', accept: 'application/json' },
    body: request.body,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' }).catch(() => null);
  if (!res) return back('The report could not be sent. Please try again, or call 112 in an emergency.');
  if (res.ok) return NextResponse.redirect(new URL('/me/reports?ok=1', request.url), 303);
  const data = (await res.json().catch(() => null)) as { message?: string; issues?: { message?: string }[] } | null;
  return back(data?.message ?? data?.issues?.[0]?.message ?? 'Please check the report and try again.');
}
