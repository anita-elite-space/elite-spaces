// Owner's verification documents (multipart) streamed to the API, then back to the Verification card.
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/owner/spaces/${id}/verification`, `/owner/studios/${id}`, {
    okMessage: 'Saved. Hidden location data was removed from photos.', hash: '#verification',
  });
}
