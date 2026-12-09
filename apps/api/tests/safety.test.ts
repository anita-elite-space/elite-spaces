// Safety (rules section 21): Code of Conduct acceptance, Report a problem, incidents and investigations.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { CONDUCT_VERSION, TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { createUser, futureDate, get, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;
let photo: Buffer;

before(async () => {
  await fs.rm(path.resolve('storage-test'), { recursive: true, force: true });
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
  photo = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#aa3355' } })
    .jpeg()
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 0/1' } })
    .toBuffer();
});
after(async () => {
  await ctx.close();
});

/** A self-registered, public talent (so it has an account that can be suspended). */
async function publicTalent(firstName: string) {
  const user = await createUser(ctx, 'renter');
  const t = (await post(ctx, '/api/talent/me', {
    legalName: `${firstName} Lastname`, firstName, category: 'dancer', city: 'Pune', headline: 'Dancer for weddings and shows',
    bio: 'Performer.', styles: 'Bollywood', languages: 'Hindi', eventTypes: ['wedding'],
  }, user.auth)).body;
  await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth);
  await post(ctx, `/api/admin/talent/${t.id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${t.id}/kyc`, { decision: 'approve', reason: 'ID checked', idType: 'pan', idLast4: '1234' }, admin.auth);
  await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
  assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 200);
  return { user, id: t.id as number, slug: t.slug as string };
}

async function report(fields: Record<string, string>, headers: Record<string, string>, files = 0) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (let i = 0; i < files; i++) form.append('evidence', new Blob([photo], { type: 'image/jpeg' }), `e${i}.jpg`);
  const res = await fetch(`${ctx.baseUrl}/api/reports`, { method: 'POST', body: form, headers });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const enquiry = () => ({ eventType: 'wedding', eventDate: futureDate(20), eventTime: '19:00', durationMinutes: 120, city: 'Pune' });

describe('Code of Conduct', () => {
  test('must be accepted before an enquiry, a Get Matched request or a talent submission', async () => {
    const t = await publicTalent('Asha');
    const fresh = await createUser(ctx, 'renter', [], { conduct: false });
    assert.equal((await get(ctx, '/api/users/me', fresh.auth)).body.conductAccepted, false);

    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, enquiry(), fresh.auth)).body.error, 'conduct_required');
    const match = await post(ctx, '/api/matches', { categories: ['dancer'], eventType: 'wedding', eventDate: futureDate(20), city: 'Pune' }, fresh.auth);
    assert.equal(match.body.error, 'conduct_required');
    await post(ctx, '/api/talent/me', { legalName: 'New Person', firstName: 'New', category: 'singer', city: 'Pune', headline: 'Singer for events', bio: 'x', styles: 'y', languages: 'z', eventTypes: ['wedding'] }, fresh.auth);
    assert.equal((await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, fresh.auth)).body.error, 'conduct_required');

    assert.equal((await post(ctx, '/api/users/me/conduct', { version: 'old-version' }, fresh.auth)).body.error, 'conduct_outdated');
    const accepted = await post(ctx, '/api/users/me/conduct', { version: CONDUCT_VERSION }, fresh.auth);
    assert.equal(accepted.body.conductAccepted, true);
    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, enquiry(), fresh.auth)).status, 201);
  });
});

describe('Report a problem', () => {
  test('signed-in users report with evidence; safety reports are due in 1 hour, others in 24; reporter sees status only', async () => {
    const t = await publicTalent('Bina');
    const reporter = await createUser(ctx, 'renter');
    assert.equal((await report({ category: 'safety', subjectType: 'talent', subjectId: String(t.id), description: 'Asked me to meet alone, felt unsafe.' }, {})).status, 401);

    const safetyReport = await report({ category: 'safety', subjectType: 'talent', subjectId: String(t.id), description: 'Asked me to meet alone, felt unsafe.' }, reporter.auth, 2);
    assert.equal(safetyReport.status, 201, JSON.stringify(safetyReport.body));
    const other = await report({ category: 'fake_profile', subjectType: 'talent', subjectId: String(t.id), description: 'These photos belong to someone else.' }, reporter.auth);

    const inc = await get(ctx, `/api/admin/incidents/${safetyReport.body.id}`, admin.auth);
    assert.equal(inc.body.isSafety, true);
    const dueIn = (new Date(inc.body.dueAt).getTime() - Date.now()) / 3_600_000;
    assert.ok(dueIn > 0.9 && dueIn <= 1.01, `safety due in 1 hour, got ${dueIn}`);
    const otherDue = (new Date((await get(ctx, `/api/admin/incidents/${other.body.id}`, admin.auth)).body.dueAt).getTime() - Date.now()) / 3_600_000;
    assert.ok(otherDue > 23.9 && otherDue <= 24.01);
    assert.equal(inc.body.reporter.id, reporter.id, 'the safety team sees who reported');
    assert.equal(inc.body.accusedTalent.id, t.id);
    assert.equal(inc.body.accusedUser.id, t.user.id);
    assert.equal(inc.body.files.length, 2);
    assert.equal(inc.body.events[0].kind, 'reported');

    // Evidence: EXIF removed; only the safety team can open it; views are logged.
    const fileUrl = `${ctx.baseUrl}/api/admin/incident-files/${inc.body.files[0].id}`;
    const file = await fetch(fileUrl, { headers: admin.auth });
    assert.equal(file.status, 200);
    assert.equal((await sharp(Buffer.from(await file.arrayBuffer())).metadata()).exif, undefined);
    const manager = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await fetch(fileUrl, { headers: manager.auth })).status, 403);
    assert.equal((await get(ctx, '/api/admin/incidents', manager.auth)).status, 403);
    const [[views]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'incident_file_view' AND entity_id = ?", [safetyReport.body.id])) as any;
    assert.equal(Number(views.n), 1);

    const mine = await get(ctx, '/api/reports/mine', reporter.auth);
    assert.deepEqual(Object.keys(mine.body.items[0]).sort(), ['category', 'createdAt', 'id', 'status', 'subjectLabel', 'subjectType']);
    assert.equal(mine.body.items.find((r: { id: number }) => r.id === safetyReport.body.id).status, 'received');
    // The reported talent sees nothing about the report or the reporter.
    assert.deepEqual((await get(ctx, '/api/reports/mine', t.user.auth)).body.items, []);
    assert.ok(!JSON.stringify((await get(ctx, '/api/talent/me', t.user.auth)).body).includes(String(reporter.id) + ','));
  });

  test('cannot report yourself; non-images refused; general reports need no subject', async () => {
    const t = await publicTalent('Chaya');
    assert.equal((await report({ category: 'misconduct', subjectType: 'talent', subjectId: String(t.id), description: 'Reporting my own profile here.' }, t.user.auth)).body.error, 'self_report');
    const form = new FormData();
    for (const [k, v] of Object.entries({ category: 'other', subjectType: 'general', description: 'A general problem with the site.' })) form.append(k, v);
    form.append('evidence', new Blob([Buffer.from('not an image')], { type: 'image/jpeg' }), 'x.jpg');
    const bad = await fetch(`${ctx.baseUrl}/api/reports`, { method: 'POST', body: form, headers: (await createUser(ctx, 'renter')).auth });
    assert.equal((await bad.json()).error, 'bad_file_type');
    const general = await report({ category: 'other', subjectType: 'general', description: 'A general problem with the site.' }, (await createUser(ctx, 'renter')).auth);
    assert.equal(general.status, 201);
  });
});

describe('Investigations', () => {
  test('starting one suspends the accused at once; no action lifts it; account deletion waits meanwhile', async () => {
    const t = await publicTalent('Divya');
    const reporter = await createUser(ctx, 'renter');
    const r = (await report({ category: 'safety', subjectType: 'talent', subjectId: String(t.id), description: 'Inappropriate comments at rehearsal.' }, reporter.auth)).body;

    const inv = await post(ctx, `/api/admin/incidents/${r.id}/investigate`, { note: 'Called the reporter; collecting details.' }, admin.auth);
    assert.equal(inv.status, 200, JSON.stringify(inv.body));
    assert.equal(inv.body.status, 'investigating');
    assert.equal(inv.body.accusedUser.suspended, true);
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 404, 'talent hidden from customers');
    assert.equal((await get(ctx, '/api/users/me', t.user.auth)).status, 401, 'suspended account is signed out');
    assert.equal((await send(ctx, 'DELETE', '/api/users/me', { confirm: 'DELETE' }, t.user.auth)).body.error, 'open_investigation');
    assert.equal((await get(ctx, '/api/reports/mine', reporter.auth)).body.items[0].status, 'under_review');

    await post(ctx, `/api/admin/incidents/${r.id}/note`, { note: 'Spoke to the talent and two witnesses.' }, admin.auth);
    const done = await post(ctx, `/api/admin/incidents/${r.id}/resolve`, { outcome: 'no_action', note: 'Not supported by witnesses.' }, admin.auth);
    assert.equal(done.body.status, 'resolved');
    assert.deepEqual(done.body.events.map((e: { kind: string }) => e.kind), ['reported', 'investigation_started', 'note', 'resolved']);
    assert.equal(done.body.accusedUser.suspended, false);
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 200, 'visible again');
    assert.equal((await get(ctx, '/api/reports/mine', reporter.auth)).body.items[0].status, 'resolved');
  });

  test('a suspension stays while another investigation about the same person is open', async () => {
    const t = await publicTalent('Esha');
    const r1 = (await report({ category: 'misconduct', subjectType: 'talent', subjectId: String(t.id), description: 'Rude to guests at the event.' }, (await createUser(ctx, 'renter')).auth)).body;
    const r2 = (await report({ category: 'safety', subjectType: 'talent', subjectId: String(t.id), description: 'Threatening messages after the event.' }, (await createUser(ctx, 'renter')).auth)).body;
    await post(ctx, `/api/admin/incidents/${r1.id}/investigate`, { note: 'Reviewing' }, admin.auth);
    await post(ctx, `/api/admin/incidents/${r2.id}/investigate`, { note: 'Reviewing' }, admin.auth);
    await post(ctx, `/api/admin/incidents/${r1.id}/resolve`, { outcome: 'warning', note: 'Warned about conduct.' }, admin.auth);
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 404, 'still hidden: the second investigation is open');
    assert.equal((await get(ctx, '/api/users/me', t.user.auth)).status, 401);
  });

  test('a permanent ban blocks the talent, deactivates the account and stops re-registration', async () => {
    const t = await publicTalent('Fatima');
    const r = (await report({ category: 'safety', subjectType: 'talent', subjectId: String(t.id), description: 'Harassment during the performance.' }, (await createUser(ctx, 'renter')).auth)).body;
    await post(ctx, `/api/admin/incidents/${r.id}/investigate`, { note: 'Serious report' }, admin.auth);
    const banned = await post(ctx, `/api/admin/incidents/${r.id}/resolve`, { outcome: 'permanent_ban', note: 'Confirmed by video evidence.', policeReferred: true }, admin.auth);
    assert.equal(banned.body.outcome, 'permanent_ban');
    assert.equal(banned.body.policeReferred, true);
    assert.equal(banned.body.accusedUser.banned, true);
    assert.equal(banned.body.accusedTalent.status, 'blocked');
    const [[fp]] = (await ctx.db.query('SELECT COUNT(*) AS n FROM blocked_talent_phones')) as any;
    assert.ok(Number(fp.n) >= 1);
    assert.equal((await post(ctx, `/api/admin/incidents/${r.id}/resolve`, { outcome: 'no_action', note: 'again' }, admin.auth)).body.error, 'incident_resolved');
  });
});
