// Passes FAQ counts (question id + view / helpful / not helpful) to the API. Nothing personal is sent.
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from '@/lib/api';

export async function POST(request: NextRequest) {
  const body = await request.text();
  if (body.length > 300) return new NextResponse(null, { status: 400 });
  // Pass the visitor's address on, so the API's rate limit counts each visitor (not this server) separately.
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) headers['x-forwarded-for'] = forwarded;
  const res = await fetch(`${API_URL}/api/faq/events`, { method: 'POST', headers, body }).catch(() => null);
  return new NextResponse(null, { status: res?.status ?? 503 });
}
