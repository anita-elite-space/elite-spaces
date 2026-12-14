// Customer check-in photos (optional; only our team sees them).
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/bookings/${id}/checkin`, `/bookings/${id}`, { okMessage: 'Check-in photos saved. Only our team sees them.', hash: '#checkin' });
}
