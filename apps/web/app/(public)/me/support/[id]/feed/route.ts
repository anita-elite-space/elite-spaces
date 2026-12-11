import type { NextRequest } from 'next/server';
import { supportFeed } from '@/lib/supportFeed';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return supportFeed(request, (id) => `/api/support/conversations/${id}`, (await params).id);
}
