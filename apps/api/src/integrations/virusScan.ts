// Virus / safety check for every uploaded file, using ClamAV's daemon (clamd) over TCP (INSTREAM command).
// No extra library: Node's built-in `net`. Production must set CLAMAV_HOST (checked in config/env.ts) and
// refuses uploads while the scanner is down. Without CLAMAV_HOST (development/tests) files are not scanned.
import fs from 'node:fs';
import net from 'node:net';
import { env } from '../config/env';

export type ScanResult = { clean: true } | { clean: false; signature: string };

let warned = false;

/** True when a scanner is configured. */
export const scannerEnabled = () => Boolean(env.CLAMAV_HOST);

/** Reads clamd's reply, e.g. "stream: OK" or "stream: Eicar-Test-Signature FOUND". Throws on errors. */
export function parseClamdReply(reply: string): ScanResult {
  const text = reply.replace(/\0/g, '').trim();
  if (/:\s*OK$/.test(text)) return { clean: true };
  const found = /:\s*(.+)\s+FOUND$/.exec(text);
  if (found) return { clean: false, signature: found[1]!.trim() };
  throw new Error(`virus scanner error: ${text.slice(0, 200)}`);
}

/** Sends one file to clamd and returns whether it is clean. Throws if the scanner cannot be reached. */
export function scanFile(filePath: string, timeoutMs = 60_000): Promise<ScanResult> {
  if (!env.CLAMAV_HOST) {
    if (!warned) {
      warned = true;
      if (env.NODE_ENV !== 'test') console.warn('[virus-scan] CLAMAV_HOST is not set: uploads are not scanned (development only).');
    }
    return Promise.resolve({ clean: true });
  }
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT });
    let reply = '';
    let done = false;
    const finish = (err: Error | null, result?: ScanResult) => {
      if (done) return;
      done = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(result!);
    };
    socket.setTimeout(timeoutMs, () => finish(new Error('virus scanner timed out')));
    socket.on('error', (e) => finish(e));
    socket.on('data', (d: Buffer) => {
      reply += d.toString('utf8');
    });
    socket.on('end', () => {
      try {
        finish(null, parseClamdReply(reply));
      } catch (e) {
        finish(e as Error);
      }
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
      stream.on('data', (chunk) => {
        const buf = chunk as Buffer;
        const size = Buffer.alloc(4);
        size.writeUInt32BE(buf.length, 0);
        if (!socket.write(Buffer.concat([size, buf]))) {
          stream.pause();
          socket.once('drain', () => stream.resume());
        }
      });
      stream.on('error', (e) => finish(e));
      stream.on('end', () => socket.write(Buffer.alloc(4))); // zero length = end of file
    });
  });
}
