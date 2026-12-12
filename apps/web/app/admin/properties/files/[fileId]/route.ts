// A verification document or video (only properties.verify admins; the API checks and records every view).
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  if (!/^\d{1,15}$/.test(fileId)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/admin/properties/files/${fileId}`, { auth: true, cacheControl: 'private, no-store' });
}
