// Lets an admin open a private talent file (ID, selfie, audition) in the browser. The API checks the
// admin's permission for that kind of file and records every view in the audit log; this only passes it on.
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE } from '@/lib/session';
import { API_URL } from '@/lib/api';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return new NextResponse('Please sign in', { status: 401 });

  const res = await fetch(`${API_URL}/api/admin/talent-media/${id}/file`, {
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store',
  }).catch(() => null);
  if (!res) return new NextResponse('The file could not be loaded', { status: 503 });
  if (!res.ok || !res.body) {
    return new NextResponse(res.status === 403 ? 'You do not have permission to view this file' : 'File not found', { status: res.status });
  }
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
      ...(res.headers.get('content-length') ? { 'content-length': res.headers.get('content-length')! } : {}),
      'content-disposition': 'inline',
      'cache-control': 'no-store, private',
      'x-content-type-options': 'nosniff',
    },
  });
}
