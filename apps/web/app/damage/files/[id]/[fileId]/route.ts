// A damage claim photo (the API checks: admins any; the owner their own; the customer only what our team shared).
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const { id, fileId } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^\d{1,15}$/.test(fileId)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/damage/${id}/files/${fileId}`, { auth: true, cacheControl: 'private, no-store' });
}
