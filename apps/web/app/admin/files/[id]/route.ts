// Lets an admin open a private talent file (ID, selfie, audition, portfolio) in the browser. The API checks
// the admin's permission for that kind of file and records views in the audit log; this only passes it on.
import { NextResponse, type NextRequest } from 'next/server';
import { streamFromApi } from '@/lib/streamFile';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) return new NextResponse('Not found', { status: 404 });
  return streamFromApi(request, `/api/admin/talent-media/${id}/file`, { auth: true, cacheControl: 'no-store, private' });
}
