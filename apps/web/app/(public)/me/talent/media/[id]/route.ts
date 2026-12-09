// A talent previews their own portfolio item (any review status).
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/talent/me/media/${id}/file`, { auth: true, cacheControl: 'no-store, private' });
}
