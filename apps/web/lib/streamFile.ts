// Passes a file from the API to the browser (photos, videos), forwarding Range requests so videos can be
// scrubbed and play in Safari. Used by the public, talent and admin file routes.
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from './api';
import { ACCESS_COOKIE } from './session';

const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

/** auth: true = sign-in required; 'optional' = send the login if there is one (e.g. studio photos). */
export async function streamFromApi(request: NextRequest, apiPath: string, opts: { auth: boolean | 'optional'; cacheControl: string }) {
  const headers: Record<string, string> = {};
  if (opts.auth) {
    const token = request.cookies.get(ACCESS_COOKIE)?.value;
    if (!token && opts.auth === true) return new NextResponse('Please sign in', { status: 401 });
    if (token) headers.authorization = `Bearer ${token}`;
  }
  const range = request.headers.get('range');
  if (range) headers.range = range;

  const res = await fetch(`${API_URL}${apiPath}`, { headers, cache: 'no-store' }).catch(() => null);
  if (!res) return new NextResponse('The file could not be loaded', { status: 503 });
  if (!(res.ok || res.status === 206) || !res.body) {
    const text = res.status === 403 ? 'You do not have permission to view this file' : res.status === 416 ? 'Range not satisfiable' : 'File not found';
    return new NextResponse(text, { status: res.status, headers: res.headers.get('content-range') ? { 'content-range': res.headers.get('content-range')! } : undefined });
  }
  const out: Record<string, string> = {
    'cache-control': opts.cacheControl,
    'content-disposition': 'inline',
    'x-content-type-options': 'nosniff',
  };
  for (const h of PASS_HEADERS) {
    const v = res.headers.get(h);
    if (v) out[h] = v;
  }
  return new NextResponse(res.body, { status: res.status, headers: out });
}
