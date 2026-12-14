// Owner's damage report (multipart) streamed to the API. It goes to Elite Spaces only, never to the customer.
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(bookingId)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/owner/bookings/${bookingId}/damage`, `/owner/damage/new?booking=${bookingId}`, {
    okMessage: 'Sent to Elite Spaces. Our team checks it and contacts the customer; you will see updates here.',
    okPath: '/owner/bookings?tab=past',
    hash: '',
  });
}
