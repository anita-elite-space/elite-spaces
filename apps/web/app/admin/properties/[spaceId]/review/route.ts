// Checklist + site visit (with photos) streamed to the API.
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ spaceId: string }> }) {
  const { spaceId } = await params;
  if (!/^\d{1,15}$/.test(spaceId)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/admin/properties/${spaceId}/review`, `/admin/properties/${spaceId}`, { okMessage: 'Checklist and site visit saved', hash: '#review' });
}
