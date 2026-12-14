// An uploaded studio photo. Live studios: anyone. Drafts and studios in review: only the owner and admins
// (the API decides, using the visitor's login if there is one).
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  const thumb = request.nextUrl.searchParams.get('size') === 'thumb';
  // "private": the same address may belong to a draft studio, so shared caches must not keep it. A photo id never
  // changes its picture (a new upload gets a new id), so the visitor's own browser may keep it for a week.
  return streamFromApi(request, `/api/spaces/photos/${id}${thumb ? '?size=thumb' : ''}`, { auth: 'optional', cacheControl: 'private, max-age=604800' });
}
