// Customer "space not ready" report with photos: streamed to the API, then back to the booking.
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/bookings/${id}/dispute`, `/bookings/${id}/report`, {
    okMessage: 'Thanks. We have told the space and our team, and will get back to you shortly.',
    okPath: `/bookings/${id}`,
    hash: '',
  });
}
