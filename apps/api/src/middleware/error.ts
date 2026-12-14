import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') { super(message); }
}

export const notFound = (_req: Request, res: Response) => res.status(404).json({ error: 'not_found' });

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) return res.status(400).json({ error: 'validation', issues: err.issues });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.code, message: err.message });
  // Body parser: too large or not valid JSON. A plain answer, no stack in the log (avoids log flooding).
  const type = (err as { type?: string })?.type;
  if (type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'That request is too large.' });
  if (type === 'entity.parse.failed' || type === 'encoding.unsupported' || type === 'charset.unsupported') {
    return res.status(400).json({ error: 'bad_request', message: 'The request could not be read.' });
  }
  console.error(err);
  return res.status(500).json({ error: 'internal' });
}
