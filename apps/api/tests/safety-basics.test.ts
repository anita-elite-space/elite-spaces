// Talent safety basics (rules section 21): emergency contacts, police verification for events with children,
// and declining for safety with no penalty.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { createUser, futureDate, get, post, randomPhone, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const contact = () => ({ name: 'Sunita Rao', relation: 'Mother', phone: randomPhone() });

/** Self-registered, public talent; with an emergency contact unless told otherwise. */
async function talent(firstName: string, opts: { contact?: boolean } = {}) {
  const user = await createUser(ctx, 'renter');
  const t = (await post(ctx, '/api/talent/me', {
    legalName: `${firstName} Privatename`, firstName, category: 'dancer', city: 'Pune', headline: 'Dancer for kids parties and weddings',
    bio: 'Performer.', styles: 'Bollywood', languages: 'Hindi', eventTypes: ['private_party', 'wedding'],
  }, user.auth)).body;
  await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth);
  await post(ctx, `/api/admin/talent/${t.id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${t.id}/kyc`, { decision: 'approve', reason: 'ID checked', idType: 'pan', idLast4: '1234' }, admin.auth);
  await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
  if (opts.contact !== false) await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [contact()] }, user.auth);
  return { user, id: t.id as number, slug: t.slug as string };
}

const policeOk = (id: number) =>
  send(ctx, 'PUT', `/api/admin/talent/${id}/police`, { verifiedUntil: futureDate(365), note: 'PCC from Pune police seen in person' }, admin.auth);

describe('emergency contacts', () => {
  test('1 to 3 other people; private to the talent and safety admins', async () => {
    const t = await talent('Asha', { contact: false });
    const me = (await get(ctx, '/api/users/me', t.user.auth)).body;
    assert.equal((await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [] }, t.user.auth)).status, 400);
    const own = await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [{ ...contact(), phone: me.phone.slice(3) }] }, t.user.auth);
    assert.equal(own.body.error, 'own_number');
    const same = contact();
    assert.equal((await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [same, { ...same, name: 'Other Person' }] }, t.user.auth)).body.error, 'duplicate_contact');
    assert.equal((await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [contact(), contact(), contact(), contact()] }, t.user.auth)).status, 400);

    const ok = await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [contact(), contact()] }, t.user.auth);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await get(ctx, '/api/talent/me/emergency-contacts', t.user.auth)).body.items.length, 2);

    // Private: not public, not for admins without safety/verification permission; views are audited.
    const pub = JSON.stringify((await get(ctx, `/api/talent/${t.slug}`)).body);
    assert.ok(!pub.includes('Sunita'));
    const manager = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await get(ctx, `/api/admin/talent/${t.id}/emergency-contacts`, manager.auth)).status, 403);
    assert.equal((await get(ctx, `/api/admin/talent/${t.id}`, manager.auth)).body.emergencyContactCount, 2, 'other admins see only the count');
    assert.equal((await get(ctx, `/api/admin/talent/${t.id}/emergency-contacts`, admin.auth)).body.items.length, 2);
    const [[v]] = (await ctx.db.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'emergency_contacts_view' AND entity_id = ?", [t.id])) as any;
    assert.equal(Number(v.n), 1);
  });

  test('no gig applications and no shortlisting without an emergency contact', async () => {
    const t = await talent('Bina', { contact: false });
    const gig = (await post(ctx, '/api/admin/gigs', {
      title: 'Dancer for a wedding', categories: ['dancer'], eventType: 'wedding', eventDate: futureDate(30), city: 'Pune', applyBy: inDays(2), publish: true,
    }, admin.auth)).body;
    assert.equal((await post(ctx, `/api/gigs/${gig.id}/apply`, { pricePaise: 1_000_000, available: true }, t.user.auth)).body.error, 'emergency_contact_required');

    const customer = await createUser(ctx, 'renter');
    const match = (await post(ctx, '/api/matches', { categories: ['dancer'], eventType: 'wedding', eventDate: futureDate(30), city: 'Pune' }, customer.auth)).body;
    assert.equal((await send(ctx, 'PUT', `/api/admin/matches/${match.id}/shortlist`, { items: [{ talentId: t.id }] }, admin.auth)).body.error, 'emergency_contact_required');
  });
});

describe('police verification and events with children', () => {
  test('safety/verification admins mark it with an expiry; customers see 🛡️ only while valid', async () => {
    const t = await talent('Chaya');
    const manager = await createUser(ctx, 'admin', ['talent.manage']);
    assert.equal((await send(ctx, 'PUT', `/api/admin/talent/${t.id}/police`, { verifiedUntil: futureDate(365), note: 'seen' }, manager.auth)).status, 403);
    assert.equal((await send(ctx, 'PUT', `/api/admin/talent/${t.id}/police`, { verifiedUntil: '2020-01-01', note: 'old certificate' }, admin.auth)).status, 400);

    const set = await policeOk(t.id);
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal(set.body.policeVerifiedUntil, futureDate(365));
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).body.policeVerified, true);

    await ctx.db.execute('UPDATE talent_profiles SET police_verified_until = ? WHERE id = ?', [futureDate(-1), t.id]);
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).body.policeVerified, false, 'expired');
    const removed = await send(ctx, 'DELETE', `/api/admin/talent/${t.id}/police`, { note: 'Certificate withdrawn' }, admin.auth);
    assert.equal(removed.body.policeVerifiedUntil, null);
  });

  test('events with children: only police-verified talent get enquiries, gigs and shortlists', async () => {
    const plain = await talent('Divya');
    const checked = await talent('Esha');
    await policeOk(checked.id);
    const customer = await createUser(ctx, 'renter');
    const enquiry = { eventType: 'private_party', eventDate: futureDate(15), eventTime: '17:00', durationMinutes: 120, city: 'Pune', involvesMinors: true };

    assert.equal((await post(ctx, `/api/talent/${plain.slug}/interest`, enquiry, customer.auth)).body.error, 'police_verification_required');
    assert.equal((await post(ctx, `/api/talent/${checked.slug}/interest`, enquiry, customer.auth)).status, 201);

    const kidsGig = (await post(ctx, '/api/admin/gigs', {
      title: 'Dancer for a kids birthday party', categories: ['dancer'], eventType: 'private_party', eventDate: futureDate(20),
      city: 'Pune', involvesMinors: true, applyBy: inDays(2), publish: true,
    }, admin.auth)).body;
    assert.ok(!(await get(ctx, '/api/gigs', plain.user.auth)).body.items.some((g: { id: number }) => g.id === kidsGig.id), 'hidden from talent without police check');
    assert.equal((await post(ctx, `/api/gigs/${kidsGig.id}/apply`, { pricePaise: 800_000, available: true }, plain.user.auth)).body.error, 'gig_not_open');
    const seen = (await get(ctx, '/api/gigs', checked.user.auth)).body.items.find((g: { id: number }) => g.id === kidsGig.id);
    assert.equal(seen.involvesMinors, true);
    assert.equal((await post(ctx, `/api/gigs/${kidsGig.id}/apply`, { pricePaise: 800_000, available: true }, checked.user.auth)).status, 200);

    const kidsMatch = (await post(ctx, '/api/matches', { categories: ['dancer'], eventType: 'private_party', eventDate: futureDate(20), city: 'Pune', involvesMinors: true }, customer.auth)).body;
    assert.equal(kidsMatch.involvesMinors, true);
    assert.equal((await send(ctx, 'PUT', `/api/admin/matches/${kidsMatch.id}/shortlist`, { items: [{ talentId: plain.id }] }, admin.auth)).body.error, 'police_verification_required');
    assert.equal((await send(ctx, 'PUT', `/api/admin/matches/${kidsMatch.id}/shortlist`, { items: [{ talentId: checked.id }] }, admin.auth)).status, 200);
  });
});

describe('declining for safety (no penalty)', () => {
  test('talent decline a shortlisted gig: removed from the customer shortlist, safety report opened, no penalty', async () => {
    const t = await talent('Farah');
    const customer = await createUser(ctx, 'renter');
    const match = (await post(ctx, '/api/matches', { categories: ['dancer'], eventType: 'wedding', eventDate: futureDate(25), city: 'Pune' }, customer.auth)).body;
    const gig = (await post(ctx, '/api/admin/gigs', {
      title: 'Sangeet dancer', categories: ['dancer'], eventType: 'wedding', eventDate: futureDate(25), city: 'Pune', applyBy: inDays(2), publish: true, matchRequestId: match.id,
    }, admin.auth)).body;
    await post(ctx, `/api/gigs/${gig.id}/apply`, { pricePaise: 1_500_000, available: true }, t.user.auth);
    const app = (await get(ctx, `/api/admin/gigs/${gig.id}`, admin.auth)).body.applications[0];
    await post(ctx, `/api/admin/gigs/${gig.id}/select`, { items: [{ applicationId: app.id }] }, admin.auth);
    assert.equal((await get(ctx, `/api/matches/${match.id}`, customer.auth)).body.shortlist.length, 1);

    assert.equal((await post(ctx, `/api/gigs/${gig.id}/decline`, { reason: '' }, t.user.auth)).status, 400, 'a reason is needed');
    const declined = await post(ctx, `/api/gigs/${gig.id}/decline`, { reason: 'Venue is a private farmhouse, all-male group' }, t.user.auth);
    assert.equal(declined.status, 200, JSON.stringify(declined.body));

    const mine = (await get(ctx, '/api/gigs', t.user.auth)).body.items.find((g: { id: number }) => g.id === gig.id);
    assert.equal(mine.myApplication.status, 'declined_safety');
    assert.equal((await get(ctx, `/api/matches/${match.id}`, customer.auth)).body.shortlist.length, 0, 'removed from the customer shortlist');
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 200, 'no penalty: still visible');
    assert.equal((await get(ctx, `/api/admin/talent/${t.id}`, admin.auth)).body.status, 'verified');

    const incidents = (await get(ctx, '/api/admin/incidents?status=open', admin.auth)).body.items;
    const inc = incidents.find((i: { subjectType: string; subjectId: number }) => i.subjectType === 'gig' && i.subjectId === gig.id);
    assert.ok(inc, 'a safety report was opened');
    assert.equal(inc.isSafety, true);
    assert.ok((new Date(inc.dueAt).getTime() - Date.now()) / 3_600_000 <= 1.01);
  });

  test('admin marks an enquiry "talent declined for safety": reason required, safety report about the customer', async () => {
    const t = await talent('Gauri');
    const customer = await createUser(ctx, 'renter');
    const enq = await post(ctx, `/api/talent/${t.slug}/interest`, { eventType: 'private_party', eventDate: futureDate(10), eventTime: '22:00', durationMinutes: 180, city: 'Pune' }, customer.auth);
    assert.equal((await send(ctx, 'PATCH', `/api/admin/enquiries/${enq.body.id}`, { status: 'talent_declined' }, admin.auth)).body.error, 'reason_required');
    const done = await send(ctx, 'PATCH', `/api/admin/enquiries/${enq.body.id}`, { status: 'talent_declined', adminNote: 'Late night private party, talent not comfortable' }, admin.auth);
    assert.equal(done.body.status, 'talent_declined');
    const inc = (await get(ctx, '/api/admin/incidents?status=open', admin.auth)).body.items.find((i: { accusedUser: { id: number } | null }) => i.accusedUser?.id === customer.id);
    assert.ok(inc, 'safety report about the customer');
  });
});
