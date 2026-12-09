// Streams a stored file to the browser, with HTTP Range support so videos can be scrubbed
// (Safari will not play an mp4 without it).
import type { Request, Response } from 'express';
import { storage, type ByteRange } from '../integrations/storage';

export interface StoredFileInfo {
  key: string;
  mimeType: string;
  sizeBytes: number;
}

/** Parses a single "bytes=start-end" range. Returns null for none, 'invalid' for one we cannot serve. */
function parseRange(header: string | undefined, size: number): ByteRange | null | 'invalid' {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  let start: number;
  let end: number;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

export async function sendStoredFile(req: Request, res: Response, file: StoredFileInfo, cacheControl: string) {
  const range = parseRange(req.headers.range, file.sizeBytes);
  const common = {
    'Content-Type': file.mimeType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-site',
  };
  if (range === 'invalid') {
    res.status(416).set({ ...common, 'Content-Range': `bytes */${file.sizeBytes}` }).end();
    return;
  }
  const stream = await storage.read(file.key, range ?? undefined);
  stream.on('error', () => res.destroy());
  if (range) {
    res.status(206).set({ ...common, 'Content-Range': `bytes ${range.start}-${range.end}/${file.sizeBytes}`, 'Content-Length': String(range.end - range.start + 1) });
  } else {
    res.status(200).set({ ...common, 'Content-Length': String(file.sizeBytes) });
  }
  stream.pipe(res);
}
