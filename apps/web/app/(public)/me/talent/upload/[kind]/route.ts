// Receives a talent's verification upload (ID + selfie, or audition video) from the browser form and
// streams it straight to the API with their login token, so big videos are never held in memory here.
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE } from '@/lib/session';
import { API_URL } from '@/lib/api';
import { isSameOrigin } from '@/lib/sameOrigin';

const TARGETS: Record<string, { path: string; ok: string }> = {
  kyc: { path: '/api/talent/me/kyc', ok: 'ID and selfie uploaded. Our team will check them, usually within 48 hours.' },
  audition: { path: '/api/talent/me/audition', ok: 'Audition uploaded. Our team will watch it soon.' },
  photos: { path: '/api/talent/me/photos', ok: 'Photos uploaded with the Elite Spaces watermark. Our team reviews them before customers see them.' },
  videos: { path: '/api/talent/me/videos', ok: 'Video uploaded. We are adding the watermark now (a minute or two), then our team reviews it.' },
};

const back = (request: NextRequest, key: 'ok' | 'error', message: string, anchor = 'verification') =>
  NextResponse.redirect(new URL(`/me/talent?${key}=${encodeURIComponent(message)}#${anchor}`, request.url), 303);

export async function POST(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const kind = (await params).kind;
  const target = TARGETS[kind];
  const anchor = kind === 'photos' || kind === 'videos' ? 'portfolio' : 'verification';
  if (!target) return new NextResponse('Not found', { status: 404 });
  if (!isSameOrigin(request)) return new NextResponse('Forbidden', { status: 403 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL('/signin?next=/me/talent', request.url), 303);

  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    'content-type': request.headers.get('content-type') ?? '',
    accept: 'application/json',
  };
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) headers['x-forwarded-for'] = forwarded;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${target.path}`, {
      method: 'POST',
      headers,
      body: request.body,
      // Stream the request body through instead of buffering it.
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
  } catch {
    return back(request, 'error', 'The upload could not be sent. Please try again.', anchor);
  }
  if (res.ok) return back(request, 'ok', target.ok, anchor);
  const data = (await res.json().catch(() => null)) as { message?: string; error?: string; issues?: { message?: string }[] } | null;
  const message = data?.message ?? data?.issues?.[0]?.message ?? 'The upload failed. Please check the files and try again.';
  return back(request, 'error', message, anchor);
}
