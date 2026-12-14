// Upload handling: files arrive in a temporary folder (multer), are checked by their real content (not the
// file name), images are re-encoded (removes hidden location/EXIF data) and videos are measured with ffmpeg.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import ffmpegPath from 'ffmpeg-static';
import { HttpError } from '../middleware/error';
import { scanFile } from '../integrations/virusScan';

// Do not keep input files open between calls: on Windows an open file cannot be deleted, so temp files would stay.
sharp.cache(false);

const TMP_DIR = path.join(os.tmpdir(), 'elite-uploads');
fs.mkdirSync(TMP_DIR, { recursive: true });

export type UploadedFiles = Record<string, Express.Multer.File[] | undefined>;

/**
 * Multer middleware for named file fields, with size limits. Errors become friendly HTTP errors.
 * Files go to the temp folder; call cleanupUploads() when done.
 */
export function receiveFiles(fields: { name: string; maxCount?: number }[], maxBytes: number) {
  const upload = multer({
    storage: multer.diskStorage({
      destination: TMP_DIR,
      filename: (_req, _file, cb) => cb(null, crypto.randomUUID()),
    }),
    limits: { fileSize: maxBytes, files: fields.reduce((n, f) => n + (f.maxCount ?? 1), 0), fields: 20, fieldSize: 10_000 },
  }).fields(fields.map((f) => ({ name: f.name, maxCount: f.maxCount ?? 1 })));

  return (req: Request, res: Response, next: NextFunction) => {
    upload(req, res, (err: unknown) => {
      if (!err) {
        scanUploads(req.files as UploadedFiles).then(() => next(), (e: unknown) => {
          cleanupUploads(req.files as UploadedFiles);
          next(e);
        });
        return;
      }
      cleanupUploads(req.files as UploadedFiles);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new HttpError(413, `That file is too large. The limit is ${Math.round(maxBytes / 1024 / 1024)} MB.`, 'file_too_large'));
        }
        return next(new HttpError(400, 'Please check the files and try again.', 'bad_upload'));
      }
      next(err);
    });
  };
}

/** Virus / safety check of every received file. Infected → 400; scanner down → 503 (never let files through). */
async function scanUploads(files?: UploadedFiles) {
  if (!files) return;
  for (const f of Object.values(files).flat()) {
    if (!f?.path) continue;
    let result;
    try {
      result = await scanFile(f.path);
    } catch (e) {
      console.error('[virus-scan] scanner unavailable:', (e as Error).message);
      throw new HttpError(503, 'We could not check this file for safety right now. Please try again in a few minutes.', 'scan_unavailable');
    }
    if (!result.clean) {
      console.warn(`[virus-scan] blocked an upload (${result.signature})`);
      throw new HttpError(400, 'This file failed our safety check and was not uploaded. Please choose a different file.', 'infected_file');
    }
  }
}

export function cleanupUploads(files?: UploadedFiles | Express.Multer.File[]) {
  if (!files) return;
  const list = Array.isArray(files) ? files : Object.values(files).flat();
  for (const f of list) if (f?.path) fs.rm(f.path, { force: true }, () => {});
}

export type DetectedType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf' | 'video/mp4' | 'video/quicktime' | 'video/webm';

/** Real file type from its first bytes. Returns null for anything we do not accept. */
export async function detectType(filePath: string): Promise<DetectedType | null> {
  const fh = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    await fh.read(buf, 0, 16, 0);
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    if (buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
    if (buf.toString('ascii', 4, 8) === 'ftyp') return buf.toString('ascii', 8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';
    return null;
  } finally {
    await fh.close();
  }
}

export const isImage = (t: DetectedType | null) => t === 'image/jpeg' || t === 'image/png' || t === 'image/webp';
export const isVideo = (t: DetectedType | null) => t === 'video/mp4' || t === 'video/quicktime' || t === 'video/webm';

export const EXTENSION: Record<DetectedType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

/**
 * Re-encodes an image as JPEG: turns it upright, limits its size and drops all metadata
 * (EXIF, GPS location, camera details). Returns the path of the new temp file.
 */
export async function cleanImage(filePath: string, maxSide = 2000): Promise<string> {
  const out = path.join(TMP_DIR, `${crypto.randomUUID()}.jpg`);
  try {
    await sharp(filePath, { failOn: 'error' })
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toFile(out);
  } catch {
    await fsp.rm(out, { force: true });
    throw new HttpError(400, 'This image could not be read. Please upload a JPG or PNG photo.', 'bad_image');
  }
  return out;
}

/**
 * Like cleanImage, but writes WebP (about a third smaller than JPEG at the same look). Used for space photos and
 * their card-size thumbnails. Metadata (EXIF, GPS) is dropped. Returns the path of the new temp file.
 */
export async function webpImage(filePath: string, maxSide: number, quality: number): Promise<string> {
  const out = path.join(TMP_DIR, `${crypto.randomUUID()}.webp`);
  try {
    await sharp(filePath, { failOn: 'error' })
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toFile(out);
  } catch {
    await fsp.rm(out, { force: true });
    throw new HttpError(400, 'This image could not be read. Please upload a JPG or PNG photo.', 'bad_image');
  }
  return out;
}

/** Runs ffmpeg with the given arguments; resolves with its log output (stderr). */
export function runFfmpeg(args: string[], timeoutMs = 10 * 60_000): Promise<{ code: number | null; log: string }> {
  if (!ffmpegPath) return Promise.reject(new Error('ffmpeg binary not found (ffmpeg-static)'));
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath as unknown as string, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    proc.stderr.on('data', (d: Buffer) => {
      if (log.length < 200_000) log += d.toString();
    });
    const timer = setTimeout(() => proc.kill('SIGKILL'), timeoutMs);
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, log });
    });
  });
}

/** Video length in seconds (rounded up), or null if ffmpeg cannot read it. */
export async function videoDurationSeconds(filePath: string): Promise<number | null> {
  const { log } = await runFfmpeg(['-hide_banner', '-i', filePath], 60_000);
  const m = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(log);
  if (!m) return null;
  return Math.ceil(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
}
