// Owner & property verification: documents, privacy, admin review with site visit, the go-live gate,
// the 14-day deadline for live spaces and file deletion 90 days after closing.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PROPERTY_CHECKLIST } from '@elite/shared';
import { createSpace, createUser, get, post, send, setOwnerRates, startTestApp, testJpeg, type TestContext } from './helpers';

let ctx: TestContext;
let pv: typeof import('../src/modules/propertyVerification/service');
let video40: Buffer;
let video10: Buffer;
const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

async function makeVideo(seconds: number): Promise<Buffer> {
  const { runFfmpeg } = await import('../src/utils/uploads');
  const out = path.join(os.tmpdir(), `elite-walkthrough-${seconds}-${Date.now()}.mp4`);
  const { code, log } = await runFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x202020:s=160x120:r=2:d=${seconds}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out,
  ]);
  assert.equal(code, 0, log);
  const buf = await fs.readFile(out);
  await fs.rm(out, { force: true });
  return buf;
}

before(async () => {
  ctx = await startTestApp();
  pv = await import('../src/modules/propertyVerification/service');
  [video40, video10] = await Promise.all([makeVideo(40), makeVideo(10)]);
});
after(async () => {
  await ctx.close();
});

type Auth = Record<string, string>;
async function upload(spaceId: number, auth: Auth, fields: Record<string, string>, files: Record<string, { data: Buffer; type: string; name: string }>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const [k, f] of Object.entries(files)) form.append(k, new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${ctx.baseUrl}/api/owner/spaces/${spaceId}/verification`, { method: 'POST', body: form, headers: auth });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}
const jpg = async () => ({ data: await testJpeg(), type: 'image/jpeg', name: 'doc.jpg' });

describe('owner & property verification', () => {
  test('owner uploads and sends; only properties.verify admins see files (audited); verify needs checklist + visit; gate before going live', async () => {
    const owner = await createUser(ctx, 'owner');
    const other = await createUser(ctx, 'owner');
    const verifier = await createUser(ctx, 'admin', ['properties.verify']);
    const reviewer = await createUser(ctx, 'admin', ['studios.review', 'studios.manage']);
    const space = await createSpace(ctx, owner.id, { status: 'pending_review' });

    // Wrong owner, wrong type, video too short.
    assert.equal((await upload(space.id, other.auth, {}, { id_front: await jpg() })).status, 404);
    assert.equal((await upload(space.id, owner.auth, {}, { electricity_bill: { data: Buffer.from('hello'), type: 'text/plain', name: 'x.txt' } })).body.error, 'bad_file_type');
    assert.equal((await upload(space.id, owner.auth, {}, { walkthrough: { data: video10, type: 'video/mp4', name: 'v.mp4' } })).body.error, 'bad_video_length');

    const rented = await upload(space.id, owner.auth, { idType: 'aadhaar', idLast4: '4321', ownership: 'rents' }, {
      id_front: await jpg(), rent_agreement: { data: pdf, type: 'application/pdf', name: 'agreement.pdf' }, electricity_bill: await jpg(),
      walkthrough: { data: video40, type: 'video/mp4', name: 'walk.mp4' },
    });
    assert.equal(rented.status, 200, JSON.stringify(rented.body));
    assert.deepEqual(rented.body.propertyVerification.missing, ['noc'], 'renters also need the owner NOC');
    assert.equal(rented.body.propertyVerification.idLast4, '4321');
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, {}, owner.auth)).status, 400, 'the declaration is required');
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, { declaration: true }, owner.auth)).body.error, 'documents_missing');
    // The website's dropdown: one "file" plus the chosen "kind".
    assert.equal((await upload(space.id, owner.auth, {}, { file: { data: pdf, type: 'application/pdf', name: 'noc.pdf' } })).body.error, 'kind_required');
    const viaDropdown = await upload(space.id, owner.auth, { kind: 'noc' }, { file: { data: pdf, type: 'application/pdf', name: 'noc.pdf' } });
    assert.equal(viaDropdown.status, 200, JSON.stringify(viaDropdown.body));
    assert.deepEqual(viaDropdown.body.propertyVerification.missing, []);
    const sent = await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, { declaration: true }, owner.auth);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.propertyVerification.status, 'submitted');
    const [[decl]] = (await ctx.db.query('SELECT declared_at FROM space_verifications WHERE space_id = ?', [space.id])) as any;
    assert.ok(decl.declared_at, 'the declaration is recorded');
    assert.equal((await upload(space.id, owner.auth, {}, { id_back: await jpg() })).body.error, 'verification_locked');
    assert.ok(!JSON.stringify(sent.body).includes('storage'), 'owners never get file locations');

    // Only properties.verify admins: list, detail, files (each opening audited).
    assert.equal((await get(ctx, `/api/admin/properties/${space.id}`, reviewer.auth)).status, 403);
    const detail = await get(ctx, `/api/admin/properties/${space.id}`, verifier.auth);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(detail.body.files.length, 5);
    const fileId = detail.body.files[0].id;
    assert.equal((await fetch(`${ctx.baseUrl}/api/admin/properties/files/${fileId}`, { headers: reviewer.auth })).status, 403);
    assert.equal((await fetch(`${ctx.baseUrl}/api/admin/properties/files/${fileId}`, { headers: verifier.auth })).status, 200);
    const [[views]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'property_doc_view' AND actor_id = ?", [verifier.id])) as any;
    assert.equal(Number(views.n), 1);
    assert.ok((await get(ctx, '/api/admin/properties', verifier.auth)).body.items.some((i: { spaceId: number }) => i.spaceId === space.id));

    // The space cannot go live before verification.
    await ctx.db.execute('UPDATE spaces SET price_per_hour_paise = 60000, description = ? WHERE id = ?', ['A space', space.id]);
    await ctx.db.execute("INSERT INTO space_photos (space_id, url, sort_order) VALUES (?, 'https://example.com/p.jpg', 0)", [space.id]);
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/verify`, {}, reviewer.auth)).body.error, 'invalid_status', 'nothing goes live before the BG team');

    // Verify needs every checklist tick and a site visit.
    const decide = (body: object) => post(ctx, `/api/admin/properties/${space.id}/decide`, body, verifier.auth);
    assert.equal((await decide({ decision: 'verify' })).body.error, 'checklist_incomplete');
    const form = new FormData();
    for (const c of PROPERTY_CHECKLIST) form.append('checklist', c);
    form.append('visitDate', '2026-12-12');
    form.append('visitBy', 'Rahul (Elite Spaces)');
    form.append('visitNotes', 'Signboard and studio match the photos');
    form.append('photos', new Blob([await testJpeg()], { type: 'image/jpeg' }), 'visit.jpg');
    const saved = await fetch(`${ctx.baseUrl}/api/admin/properties/${space.id}/review`, { method: 'POST', body: form, headers: verifier.auth });
    assert.equal(saved.status, 200);
    const ok = await decide({ decision: 'verify' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'verified');
    assert.equal(ok.body.spaceStatus, 'bg_approved', 'the BG team sent it for final approval');
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/verify`, {}, reviewer.auth)).status, 200, 'now it can go live');
    const pub = await get(ctx, `/api/spaces/${space.slug}`);
    assert.equal(pub.body.verifiedSpace, true);
    assert.ok(!JSON.stringify(pub.body).includes('4321'), 'customers never see ID details');
    assert.ok((await get(ctx, '/api/notifications', owner.auth)).body.items.some((n: { title: string }) => n.title === 'Owner & property verified'));
  });

  test('a new space sends its documents with Send for review; changeable until then, locked after; owner can view own files', async () => {
    const owner = await createUser(ctx, 'owner');
    const other = await createUser(ctx, 'owner');
    const space = await createSpace(ctx, owner.id, { status: 'draft' });
    await ctx.db.execute("UPDATE spaces SET description = 'Big hall' WHERE id = ?", [space.id]);
    await ctx.db.execute("INSERT INTO space_photos (space_id, url, sort_order) VALUES (?, 'https://example.com/p.jpg', 0)", [space.id]);
    assert.equal((await setOwnerRates(ctx, space.id, owner.auth)).status, 200);
    const submit = (body: object) => post(ctx, `/api/owner/spaces/${space.id}/submit`, { acceptTerms: true, ...body }, owner.auth);

    // Uploading does not send anything to our team, and the card's own Send is not used for a draft.
    const up = await upload(space.id, owner.auth, { idType: 'pan', idLast4: 'EF56', ownership: 'owns' }, { id_front: await jpg(), index_ii: await jpg() });
    assert.equal(up.body.propertyVerification.status, 'not_started');
    assert.equal(up.body.propertyVerification.editable, true);
    assert.equal(up.body.propertyVerification.sendSeparately, false);
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, { declaration: true }, owner.auth)).body.error, 'send_with_space');

    // Send for review needs every document and the declaration.
    const missing = await submit({ declaration: true });
    assert.equal(missing.body.error, 'documents_missing');
    assert.match(missing.body.message, /Electricity bill/);
    // Still changeable: replace the ID and add the bill.
    await upload(space.id, owner.auth, {}, { id_front: await jpg(), electricity_bill: await jpg() });
    assert.equal((await submit({})).body.error, 'declaration_required');
    const [[still]] = (await ctx.db.query('SELECT status FROM spaces WHERE id = ?', [space.id])) as any;
    assert.equal(still.status, 'draft', 'a refused send changes nothing');

    const sent = await submit({ declaration: true });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const mine = (await get(ctx, `/api/owner/spaces/${space.id}`, owner.auth)).body;
    assert.equal(mine.status, 'pending_review');
    assert.equal(mine.propertyVerification.status, 'submitted', 'documents went with the space');
    assert.equal(mine.propertyVerification.editable, false);
    assert.equal((await upload(space.id, owner.auth, {}, { id_back: await jpg() })).body.error, 'verification_locked', 'locked after sending');

    // The owner can open their own current files (audited); nobody else through this route.
    const fileId = mine.propertyVerification.uploaded.find((u: { kind: string }) => u.kind === 'id_front').fileId;
    const view = await fetch(`${ctx.baseUrl}/api/owner/spaces/${space.id}/verification/files/${fileId}`, { headers: owner.auth });
    assert.equal(view.status, 200);
    assert.equal(view.headers.get('cache-control'), 'private, no-store');
    assert.equal((await fetch(`${ctx.baseUrl}/api/owner/spaces/${space.id}/verification/files/${fileId}`, { headers: other.auth })).status, 404);
    const [[logged]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'property_doc_view_owner' AND entity_id = ?", [space.id])) as any;
    assert.equal(Number(logged.n), 1);
  });

  test('the walkthrough video is optional: send and verify without it', async () => {
    const owner = await createUser(ctx, 'owner');
    const verifier = await createUser(ctx, 'admin', ['properties.verify']);
    const space = await createSpace(ctx, owner.id, { status: 'pending_review' });
    await ctx.db.execute("UPDATE spaces SET description = 'Hall' WHERE id = ?", [space.id]);
    await ctx.db.execute("INSERT INTO space_photos (space_id, url, sort_order) VALUES (?, 'https://example.com/p.jpg', 0)", [space.id]);
    const up = await upload(space.id, owner.auth, { idType: 'pan', idLast4: 'CD34', ownership: 'owns' }, {
      id_front: await jpg(), index_ii: await jpg(), electricity_bill: await jpg(),
    });
    assert.deepEqual(up.body.propertyVerification.missing, [], 'nothing missing without a video');
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, { declaration: true }, owner.auth)).status, 200);

    const form = new FormData();
    for (const c of PROPERTY_CHECKLIST.filter((c) => c !== 'video_matches_photos')) form.append('checklist', c);
    form.append('visitDate', '2026-12-12');
    const saved = await fetch(`${ctx.baseUrl}/api/admin/properties/${space.id}/review`, { method: 'POST', body: form, headers: verifier.auth });
    assert.equal(saved.status, 200);
    const ok = await post(ctx, `/api/admin/properties/${space.id}/decide`, { decision: 'verify' }, verifier.auth);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'verified');
  });

  test('send back with reasons; owner can change documents again', async () => {
    const owner = await createUser(ctx, 'owner');
    const verifier = await createUser(ctx, 'admin', ['properties.verify']);
    const space = await createSpace(ctx, owner.id, { status: 'pending_review' });
    await upload(space.id, owner.auth, { idType: 'pan', idLast4: 'AB12', ownership: 'owns' }, {
      id_front: await jpg(), index_ii: await jpg(), electricity_bill: await jpg(), walkthrough: { data: video40, type: 'video/mp4', name: 'w.mp4' },
    });
    assert.equal((await post(ctx, `/api/owner/spaces/${space.id}/verification/submit`, { declaration: true }, owner.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/properties/${space.id}/decide`, { decision: 'send_back' }, verifier.auth)).body.error, 'reason_required');
    const back = await post(ctx, `/api/admin/properties/${space.id}/decide`, { decision: 'send_back', reasons: ['bill_old'], note: 'Please upload this month’s bill' }, verifier.auth);
    assert.equal(back.body.status, 'changes_requested');
    const again = await upload(space.id, owner.auth, {}, { electricity_bill: await jpg() });
    assert.equal(again.status, 200);
    assert.deepEqual(again.body.propertyVerification.reasons, ['bill_old']);
  });

  test('live spaces have 14 days, then are paused; files go 90 days after closing', async () => {
    const owner = await createUser(ctx, 'owner');
    const live = await createSpace(ctx, owner.id);
    await ctx.db.execute("INSERT INTO space_verifications (space_id, status, deadline_at) VALUES (?, 'not_started', UTC_TIMESTAMP() + INTERVAL 14 DAY)", [live.id]);
    await pv.suspendOverdue();
    const status = async (id: number) => (((await ctx.db.query('SELECT status FROM spaces WHERE id = ?', [id])) as any)[0][0].status);
    assert.equal(await status(live.id), 'verified', 'still within 14 days');
    const mine = await get(ctx, `/api/owner/spaces/${live.id}`, owner.auth);
    assert.ok(mine.body.propertyVerification.deadlineAt);
    await ctx.db.execute('UPDATE space_verifications SET deadline_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE space_id = ?', [live.id]);
    await pv.suspendOverdue();
    assert.equal(await status(live.id), 'suspended');

    const closed = await createSpace(ctx, owner.id);
    await upload(closed.id, owner.auth, {}, { id_front: await jpg() });
    await ctx.db.execute("UPDATE spaces SET status = 'closed', close_approved_at = UTC_TIMESTAMP() - INTERVAL 91 DAY WHERE id = ?", [closed.id]);
    assert.ok((await pv.deleteExpiredFiles()) >= 1);
    const [[left]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM space_verification_files WHERE space_id = ?', [closed.id])) as any;
    assert.equal(Number(left.n), 0);
  });

  test('BG team: read-only; sends back to the owner or forward; final approver approves or returns it to the BG team', async () => {
    const owner = await createUser(ctx, 'owner');
    const bg = await createUser(ctx, 'admin', ['properties.verify']);
    const approver = await createUser(ctx, 'admin', ['studios.review', 'studios.manage']);
    const space = await createSpace(ctx, owner.id, { status: 'pending_review' });
    const id = space.id;
    await ctx.db.execute("UPDATE spaces SET description = 'Big hall' WHERE id = ?", [id]);
    await ctx.db.execute("INSERT INTO space_photos (space_id, url, sort_order) VALUES (?, 'https://example.com/p.jpg', 0)", [id]);
    await ctx.db.execute("INSERT INTO space_verifications (space_id, status, id_type, id_last4, ownership, submitted_at) VALUES (?, 'submitted', 'pan', 'GH78', 'owns', UTC_TIMESTAMP())", [id]);
    const spaceStatus = async () => (((await ctx.db.query('SELECT status FROM spaces WHERE id = ?', [id])) as any)[0][0].status);

    // Read-only: the BG team can read every detail but change nothing.
    assert.equal((await get(ctx, `/api/admin/spaces/${id}`, bg.auth)).status, 200);
    assert.equal((await send(ctx, 'PATCH', `/api/admin/spaces/${id}`, { name: 'BG edit' }, bg.auth)).status, 403);
    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${id}/hours`, { hours: [] }, bg.auth)).status, 403);
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, bg.auth)).status, 403, 'final approval is not the BG team');
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/verify`, {}, approver.auth)).body.error, 'invalid_status', 'approver waits for the BG team');

    // BG sends it back to the owner: a draft again, details and documents open for changes.
    const back = await post(ctx, `/api/admin/properties/${id}/decide`, { decision: 'send_back', spaceReasons: ['photo_quality'], reasons: ['bill_old'], note: 'Please add a recent bill and brighter photos' }, bg.auth);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(await spaceStatus(), 'draft');
    const mine = (await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).body;
    assert.equal(mine.propertyVerification.status, 'changes_requested');
    assert.match(mine.reviewNote, /recent bill/);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { description: 'Big hall, brighter now' }, owner.auth)).status, 200, 'owner can edit again');
    assert.equal((await get(ctx, '/api/notifications', owner.auth)).body.items[0].title, 'Your space needs a few changes');

    // Owner re-sends (documents again with the declaration); BG ticks everything and sends it forward.
    await ctx.db.execute("UPDATE space_verifications SET status = 'submitted' WHERE space_id = ?", [id]);
    await ctx.db.execute("UPDATE spaces SET status = 'pending_review' WHERE id = ?", [id]);
    const form = new FormData();
    for (const c of PROPERTY_CHECKLIST.filter((c) => c !== 'video_matches_photos')) form.append('checklist', c);
    form.append('visitDate', '2026-12-14');
    assert.equal((await fetch(`${ctx.baseUrl}/api/admin/properties/${id}/review`, { method: 'POST', body: form, headers: bg.auth })).status, 200);
    const fwd = await post(ctx, `/api/admin/properties/${id}/decide`, { decision: 'verify', note: 'All checked on site' }, bg.auth);
    assert.equal(fwd.status, 200, JSON.stringify(fwd.body));
    assert.equal(await spaceStatus(), 'bg_approved');
    const approverBell = (await get(ctx, '/api/notifications', approver.auth)).body.items;
    assert.ok(approverBell.some((n: { title: string }) => n.title === 'Space ready for final approval'));
    const adminView = (await get(ctx, `/api/admin/spaces/${id}`, approver.auth)).body;
    assert.ok(adminView.bgVerified?.at, 'who and when the BG team checked it');

    // The final approver returns it to the BG team (documents back in their queue), then BG forwards it again.
    assert.equal((await post(ctx, `/api/admin/spaces/${id}/return-to-bg`, { reason: 'Please re-check the address' }, approver.auth)).status, 200);
    assert.equal(await spaceStatus(), 'pending_review');
    assert.equal((await get(ctx, `/api/admin/properties/${id}`, bg.auth)).body.status, 'submitted');
    assert.ok((await get(ctx, '/api/notifications', bg.auth)).body.items.some((n: { title: string }) => n.title === 'Space returned for another check'));
    assert.equal((await post(ctx, `/api/admin/properties/${id}/decide`, { decision: 'verify' }, bg.auth)).status, 200);

    // Final approval: live.
    await ctx.db.execute('UPDATE spaces SET price_per_hour_paise = 60000 WHERE id = ?', [id]);
    const live = await post(ctx, `/api/admin/spaces/${id}/verify`, {}, approver.auth);
    assert.equal(live.status, 200, JSON.stringify(live.body));
    assert.equal(live.body.status, 'verified');
    const kinds = (await get(ctx, `/api/owner/spaces/${id}`, owner.auth)).body.reviewHistory.map((e: { kind: string }) => e.kind);
    for (const k of ['sent_back', 'bg_approved', 'returned_to_bg', 'approved']) assert.ok(kinds.includes(k), `history has ${k}`);
  });
});
