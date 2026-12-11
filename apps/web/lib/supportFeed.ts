// Shared by the two chat "feed" route handlers: the chat window asks for new messages every few seconds.
import { NextResponse, type NextRequest } from 'next/server';
import { api, ApiError } from './api';

export async function supportFeed(request: NextRequest, apiPath: (id: string) => string, id: string) {
  if (!/^\d{1,15}$/.test(id)) return NextResponse.json({ error: 'chat_not_found' }, { status: 404 });
  const after = request.nextUrl.searchParams.get('after');
  const query = after && /^\d{1,15}$/.test(after) ? `?after=${after}` : '';
  try {
    return NextResponse.json(await api(`${apiPath(id)}${query}`), { headers: { 'cache-control': 'no-store, private' } });
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ error: err.code, message: err.message }, { status: err.status });
    throw err;
  }
}
