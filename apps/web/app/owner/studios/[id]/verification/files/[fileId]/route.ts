// The owner opens one of their own verification documents (the API checks it is their space and records the view).
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const { id, fileId } = await params;
  if (!/^\d{1,15}$/.test(id) || !/^\d{1,15}$/.test(fileId)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/owner/spaces/${id}/verification/files/${fileId}`, { auth: true, cacheControl: 'private, no-store' });
}
