// Owner's reply (text + optional photos) to a customer's report.
import { NextResponse, type NextRequest } from 'next/server';
import { forwardPhotoUpload } from '@/lib/photoUpload';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return forwardPhotoUpload(request, `/api/owner/disputes/${id}/reply`, `/owner/disputes/${id}`, {
    okMessage: 'Reply sent to our team', hash: '',
  });
}
