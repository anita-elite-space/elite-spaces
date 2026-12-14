// Customer's reply to a damage claim (to Elite Spaces only).
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; claimId: string }> }) {
  const { id, claimId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^\d{1,15}$/.test(claimId)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/damage/${claimId}/respond`, `/bookings/${id}`, { okMessage: 'Thanks, our team has your reply and will decide soon.', hash: '#damage' });
}
