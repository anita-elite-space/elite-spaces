// Admin uploads portfolio photos/videos for a talent (approved straight away). Streams the form to the API,
// which checks the admin's permission.
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE } from '@/lib/session';
import { API_URL } from '@/lib/api';
import { isSameOrigin } from '@/lib/sameOrigin';

const OK: Record<string, string> = {
  photos: 'Photos uploaded and watermarked',
  videos: 'Video uploaded. The watermark is being added now (a minute or two).',
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  if (!/^\d{1,15}$/.test(id) || !OK[kind]) return new NextResponse('Not found', { status: 404 });
  if (!isSameOrigin(request)) return new NextResponse('Forbidden', { status: 403 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL(`/signin?next=/admin/talent/${id}`, request.url), 303);
  const back = (key: 'ok' | 'error', message: string) =>
    NextResponse.redirect(new URL(`/admin/talent/${id}?${key}=${encodeURIComponent(message)}#portfolio`, request.url), 303);

  const res = await fetch(`${API_URL}/api/admin/talent/${id}/${kind}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': request.headers.get('content-type') ?? '', accept: 'application/json' },
    body: request.body,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' }).catch(() => null);
  if (!res) return back('error', 'The upload could not be sent. Please try again.');
  if (res.ok) return back('ok', OK[kind]);
  const data = (await res.json().catch(() => null)) as { message?: string } | null;
  return back('error', data?.message ?? 'The upload failed.');
}
