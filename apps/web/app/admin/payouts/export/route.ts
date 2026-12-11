// CSV of a week's owner payouts for the bank transfers (admins with payments.manage; the API checks).
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/session';

export async function GET(request: NextRequest) {
  const week = request.nextUrl.searchParams.get('week') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return new NextResponse('Choose a week', { status: 400 });
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return new NextResponse('Please sign in', { status: 401 });
  const res = await fetch(`${API_URL}/api/admin/payouts/export.csv?week=${week}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return new NextResponse('The CSV could not be made', { status: res?.status ?? 503 });
  return new NextResponse(await res.text(), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="elite-spaces-payouts-${week}.csv"`,
      'cache-control': 'no-store, private',
    },
  });
}
