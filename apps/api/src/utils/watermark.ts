// Watermarks for portfolio media (rules section 3: "All photos and videos are shown with our watermark").
// One transparent PNG overlay is drawn at the exact size of the photo/video frame:
// a bold "ELITE SPACES" mark in the bottom-right corner plus a faint diagonal pattern across the frame,
// so the watermark cannot simply be cropped away. The same overlay is used for photos (sharp) and videos (ffmpeg).
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { runFfmpeg } from './uploads';

const TMP_DIR = path.join(os.tmpdir(), 'elite-uploads');

/** SVG overlay for a frame of the given size. Plain sans-serif text (needs a system font, e.g. DejaVu on Linux). */
function overlaySvg(width: number, height: number): string {
  const corner = Math.max(14, Math.round(Math.min(width, height) * 0.045));
  const tile = Math.max(10, Math.round(Math.min(width, height) * 0.035));
  const pad = Math.round(corner * 0.8);
  // Faint diagonal pattern: repeated text rows, rotated across the frame.
  const rows: string[] = [];
  const stepY = tile * 6;
  const stepX = tile * 14;
  const diag = Math.ceil(Math.hypot(width, height));
  for (let y = -diag; y < diag; y += stepY) {
    for (let x = -diag; x < diag; x += stepX) {
      rows.push(`<text x="${x}" y="${y}">ELITE SPACES</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <g transform="translate(${width / 2} ${height / 2}) rotate(-30)" font-family="DejaVu Sans, Arial, Helvetica, sans-serif"
     font-size="${tile}" font-weight="700" fill="#ffffff" fill-opacity="0.12" letter-spacing="2">${rows.join('')}</g>
  <g font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="800" font-size="${corner}" text-anchor="end">
    <text x="${width - pad + 2}" y="${height - pad + 2}" fill="#000000" fill-opacity="0.45" letter-spacing="1">ELITE SPACES</text>
    <text x="${width - pad}" y="${height - pad}" fill="#ffffff" fill-opacity="0.85" letter-spacing="1">ELITE SPACES</text>
  </g>
</svg>`;
}

export async function watermarkOverlay(width: number, height: number): Promise<Buffer> {
  return sharp(Buffer.from(overlaySvg(width, height))).png().toBuffer();
}

/**
 * Photo: upright, max 1600px, watermark burned in, all metadata (EXIF/GPS) dropped, saved as JPEG.
 * Returns the temp output path and its size.
 */
export async function watermarkPhoto(filePath: string): Promise<{ path: string; width: number; height: number }> {
  const { data, info } = await sharp(filePath, { failOn: 'error' })
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });
  const out = path.join(TMP_DIR, `${crypto.randomUUID()}.jpg`);
  await sharp(data)
    .composite([{ input: await watermarkOverlay(info.width, info.height), top: 0, left: 0 }])
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(out);
  return { path: out, width: info.width, height: info.height };
}

/** Frame size of a video as displayed (rotation from phones applied), read from ffmpeg's log. */
export async function videoFrameSize(filePath: string): Promise<{ width: number; height: number } | null> {
  const { log } = await runFfmpeg(['-hide_banner', '-i', filePath], 60_000);
  const m = /Stream #\d+:\d+.*Video:.*?,\s(\d{2,5})x(\d{2,5})/.exec(log);
  if (!m) return null;
  let width = Number(m[1]);
  let height = Number(m[2]);
  if (/rotation of -?(90|270)\.00 degrees|rotate\s*:\s*(90|270)/.test(log)) [width, height] = [height, width];
  return { width, height };
}

/** Even numbers (needed by H.264) after fitting inside maxSide. */
function fit(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/**
 * Video: scaled to at most 1280px, watermark burned into every frame, metadata removed, H.264/AAC mp4
 * with "faststart" so it plays while downloading. Returns the temp output path and frame size.
 */
export async function watermarkVideo(filePath: string, maxSeconds: number): Promise<{ path: string; width: number; height: number }> {
  const frame = await videoFrameSize(filePath);
  if (!frame) throw new Error('Could not read the video frame size');
  const size = fit(frame.width, frame.height, 1280);
  const overlayPath = path.join(TMP_DIR, `${crypto.randomUUID()}.png`);
  const out = path.join(TMP_DIR, `${crypto.randomUUID()}.mp4`);
  await fsp.writeFile(overlayPath, await watermarkOverlay(size.width, size.height));
  try {
    const { code, log } = await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', filePath,
      '-i', overlayPath,
      '-filter_complex', `[0:v]scale=${size.width}:${size.height},setsar=1[v];[v][1:v]overlay=0:0,format=yuv420p[out]`,
      '-map', '[out]', '-map', '0:a?',
      '-t', String(maxSeconds),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
      '-c:a', 'aac', '-b:a', '128k',
      '-map_metadata', '-1',
      '-movflags', '+faststart',
      out,
    ]);
    if (code !== 0) throw new Error(`ffmpeg failed: ${log.slice(-500)}`);
    return { path: out, ...size };
  } catch (err) {
    await fsp.rm(out, { force: true });
    throw err;
  } finally {
    await fsp.rm(overlayPath, { force: true });
  }
}
