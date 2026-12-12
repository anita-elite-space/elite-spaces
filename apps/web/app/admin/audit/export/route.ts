// CSV of the filtered Audit log (admins with "Manage admins"; the API checks the permission).
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/session';

const ALLOWED = ['who', 'actorId', 'area', 'action', 'from', 'to', 'entity', 'entityId'];

export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return new NextResponse('Please sign in', { status: 401 });
  const q = new URLSearchParams();
  for (const k of ALLOWED) {
    const v = request.nextUrl.searchParams.get(k);
    if (v) q.set(k, v.slice(0, 80));
  }
  const res = await fetch(`${API_URL}/api/admin/audit/export.csv?${q}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return new NextResponse('The CSV could not be made', { status: res?.status ?? 503 });
  return new NextResponse(await res.text(), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="elite-spaces-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store, private',
    },
  });
}
