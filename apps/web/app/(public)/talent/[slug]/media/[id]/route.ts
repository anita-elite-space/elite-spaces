// Public, approved, watermarked portfolio photo or video of a talent visible to customers.
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/talent/${slug}/media/${id}`, { auth: false, cacheControl: 'public, max-age=3600' });
}
