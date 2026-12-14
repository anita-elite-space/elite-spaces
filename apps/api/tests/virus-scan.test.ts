// Virus / safety check on uploads: clamd replies are understood, infected files are refused and deleted,
// and uploads are refused (never let through) when the scanner is down.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createSpace, createUser, post, startTestApp, testJpeg, uploadSpacePhotos, type TestContext } from './helpers';

const MARKER = 'ELITE-TEST-VIRUS';
let ctx: TestContext;
let env: typeof import('../src/config/env').env;
let fakeClamd: net.Server;
let scanned = 0;

/** A tiny stand-in for clamd: reads one INSTREAM upload and calls it infected if it contains MARKER. */
function startFakeClamd(): Promise<net.Server> {
  const server = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    let body = Buffer.alloc(0);
    let headerSeen = false;
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!headerSeen) {
        const end = buf.indexOf(0);
        if (end < 0) return;
        assert.equal(buf.subarray(0, end).toString(), 'zINSTREAM');
        buf = buf.subarray(end + 1);
        headerSeen = true;
      }
      while (buf.length >= 4) {
        const len = buf.readUInt32BE(0);
        if (len === 0) {
          scanned++;
          socket.end(body.includes(MARKER) ? 'stream: Elite-Test-Signature FOUND\0' : 'stream: OK\0');
          return;
        }
        if (buf.length < 4 + len) return;
        body = Buffer.concat([body, buf.subarray(4, 4 + len)]);
        buf = buf.subarray(4 + len);
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

before(async () => {
  ctx = await startTestApp();
  env = (await import('../src/config/env')).env;
  fakeClamd = await startFakeClamd();
});
after(async () => {
  env.CLAMAV_HOST = undefined;
  await new Promise((r) => fakeClamd.close(r));
  await ctx.close();
});

async function ownerWithDraft() {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name: 'Scan Owner' }, user.auth);
  const auth = { authorization: `Bearer ${res.body.accessToken}` };
  const space = await createSpace(ctx, user.id, { status: 'draft' });
  return { auth, space };
}

async function tempFiles() {
  const dir = path.join(os.tmpdir(), 'elite-uploads');
  return (await fs.readdir(dir).catch(() => [])).length;
}

describe('virus scan', () => {
  test('clamd replies are read correctly', async () => {
    const { parseClamdReply } = await import('../src/integrations/virusScan');
    assert.deepEqual(parseClamdReply('stream: OK\0'), { clean: true });
    assert.deepEqual(parseClamdReply('stream: Eicar-Test-Signature FOUND\0'), { clean: false, signature: 'Eicar-Test-Signature' });
    assert.throws(() => parseClamdReply('INSTREAM size limit exceeded. ERROR\0'));
    assert.throws(() => parseClamdReply(''));
  });

  test('clean files pass, infected files are refused and removed', async () => {
    env.CLAMAV_HOST = '127.0.0.1';
    env.CLAMAV_PORT = (fakeClamd.address() as AddressInfo).port;
    const { auth, space } = await ownerWithDraft();

    const before = scanned;
    const ok = await uploadSpacePhotos(ctx, `/api/owner/spaces/${space.id}/photos`, auth, [await testJpeg()]);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(scanned, before + 1, 'the file was scanned');

    const filesBefore = await tempFiles();
    const infected = Buffer.concat([await testJpeg(), Buffer.from(MARKER)]);
    const bad = await uploadSpacePhotos(ctx, `/api/owner/spaces/${space.id}/photos`, auth, [await testJpeg(), infected]);
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error, 'infected_file');
    await new Promise((r) => setTimeout(r, 100));
    assert.ok((await tempFiles()) <= filesBefore, 'the uploaded files were deleted');
    const [rows] = (await ctx.db.query('SELECT COUNT(*) AS n FROM space_photos WHERE space_id = ?', [space.id])) as any;
    assert.equal(Number(rows[0].n), 1, 'nothing from the refused upload was saved');
  });

  test('when the scanner is down uploads are refused, not let through', async () => {
    env.CLAMAV_HOST = '127.0.0.1';
    env.CLAMAV_PORT = 1; // nothing listens here
    const { auth, space } = await ownerWithDraft();
    const res = await uploadSpacePhotos(ctx, `/api/owner/spaces/${space.id}/photos`, auth, [await testJpeg()]);
    assert.equal(res.status, 503);
    assert.equal(res.body.error, 'scan_unavailable');
    env.CLAMAV_HOST = undefined;
  });
});
