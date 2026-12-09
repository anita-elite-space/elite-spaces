// Open gigs board (rules section 20): admin posts, matching verified talent apply with a price,
// admin selects up to 3 and sends them to the customer (into the Get Matched shortlist when linked).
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

const gig = (over: Record<string, unknown> = {}) => ({
  title: 'Sangeet choreographer for 150 guests',
  categories: ['choreographer'],
  eventType: 'wedding',
  eventDate: futureDate(30),
  eventTime: '19:00',
  durationMinutes: 180,
  city: 'Pune',
  area: 'Baner',
  guests: 150,
  budgetMinPaise: 2_000_000,
  budgetMaxPaise: 4_000_000,
  requirements: 'Family sangeet, 4 rehearsals at home',
  applyBy: inDays(3),
  publish: true,
  ...over,
});

/** A self-registered talent, verified with the ID Verified badge (so they can see gigs). */
async function verifiedTalent(firstName: string, category = 'choreographer', extra: Record<string, unknown> = {}) {
  const user = await createUser(ctx, 'renter');
  const created = await post(ctx, '/api/talent/me', {
    legalName: `${firstName} Hiddensurname`, firstName, category, city: 'Pune', headline: `${category} for weddings and shows`,
    bio: 'Experienced performer.', styles: 'Bollywood', languages: 'Hindi, Marathi', eventTypes: ['wedding'], ...extra,
  }, user.auth);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth);
  await post(ctx, `/api/admin/talent/${id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'ID checked', idType: 'pan', idLast4: '1234' }, admin.auth);
  const b = await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
  assert.equal(b.status, 200, JSON.stringify(b.body));
  // Safety rule: an emergency contact before getting work.
  const c = await send(ctx, 'PUT', '/api/talent/me/emergency-contacts', { contacts: [{ name: 'Parent', relation: 'Mother', phone: randomPhone() }] }, user.auth);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  return { user, id };
}

describe('posting gigs', () => {
  test('admin creates a gig; dates must be in the future; contact details refused; talent.manage only', async () => {
    const res = await post(ctx, '/api/admin/gigs', gig(), admin.auth);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.status, 'open');
    assert.equal((await post(ctx, '/api/admin/gigs', gig({ eventDate: '2020-01-01' }), admin.auth)).status, 400);
    assert.equal((await post(ctx, '/api/admin/gigs', gig({ applyBy: inDays(-1) }), admin.auth)).status, 400);
    assert.equal((await post(ctx, '/api/admin/gigs', gig({ requirements: 'Call the bride on 98765 43210' }), admin.auth)).body.error, 'contact_details');
    const other = await createUser(ctx, 'admin', ['studios.manage']);
    assert.equal((await post(ctx, '/api/admin/gigs', gig(), other.auth)).status, 403);
  });
});

describe('talent and gigs', () => {
  test('only verified talent of a matching category see open gigs; never the budget or the customer', async () => {
    const g = (await post(ctx, '/api/admin/gigs', gig(), admin.auth)).body;
    const draft = (await post(ctx, '/api/admin/gigs', gig({ publish: false, title: 'Draft gig not visible' }), admin.auth)).body;
    const choreo = await verifiedTalent('Charu');
    const singer = await verifiedTalent('Sur', 'singer');

    const seen = await get(ctx, '/api/gigs', choreo.user.auth);
    assert.equal(seen.body.eligible, true);
    const mine = seen.body.items.find((x: { id: number }) => x.id === g.id);
    assert.ok(mine, 'matching gig is visible');
    assert.ok(!seen.body.items.some((x: { id: number }) => x.id === draft.id), 'drafts are not visible');
    const text = JSON.stringify(seen.body);
    for (const secret of ['budget', '2000000', '4000000', 'matchRequest']) assert.ok(!text.includes(secret), `talent must not see ${secret}`);
    assert.equal((await get(ctx, '/api/gigs/count', choreo.user.auth)).body.count >= 1, true);

    assert.ok(!(await get(ctx, '/api/gigs', singer.user.auth)).body.items.some((x: { id: number }) => x.id === g.id), 'other categories do not see it');

    // Not yet verified: no gigs.
    const newbie = await createUser(ctx, 'renter');
    await post(ctx, '/api/talent/me', { legalName: 'New Person', firstName: 'New', category: 'choreographer', city: 'Pune', headline: 'Just joined here' }, newbie.auth);
    const none = await get(ctx, '/api/gigs', newbie.auth);
    assert.equal(none.body.eligible, false);
    assert.equal((await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 2_500_000, available: true }, newbie.auth)).body.error, 'not_eligible');
  });

  test('apply with a price, edit, withdraw and re-apply; one application per gig; contact details refused', async () => {
    const g = (await post(ctx, '/api/admin/gigs', gig(), admin.auth)).body;
    const t = await verifiedTalent('Dev');
    const leak = await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 2_500_000, available: true, message: 'DM me on Insta' }, t.user.auth);
    assert.equal(leak.body.error, 'contact_details');

    const first = await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 2_500_000, available: true, message: 'Done 40 sangeets' }, t.user.auth);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.deepEqual(first.body.myApplication, { pricePaise: 2_500_000, message: 'Done 40 sangeets', available: true, status: 'applied' });
    const edited = await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 2_200_000, available: true }, t.user.auth);
    assert.equal(edited.body.myApplication.pricePaise, 2_200_000);

    const detail = await get(ctx, `/api/admin/gigs/${g.id}`, admin.auth);
    assert.equal(detail.body.applications.length, 1, 'still one application');
    assert.equal(detail.body.applications[0].talent.displayName, 'Dev');
    assert.ok(!JSON.stringify(detail.body).includes('Hiddensurname'));

    assert.equal((await post(ctx, `/api/gigs/${g.id}/withdraw`, {}, t.user.auth)).body.myApplication.status, 'withdrawn');
    assert.equal((await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 2_300_000, available: false }, t.user.auth)).body.myApplication.status, 'applied');
  });

  test('applications stop after the apply-by time or when the gig is closed', async () => {
    const g = (await post(ctx, '/api/admin/gigs', gig(), admin.auth)).body;
    const t = await verifiedTalent('Ela');
    await post(ctx, `/api/admin/gigs/${g.id}/close`, {}, admin.auth);
    assert.equal((await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 1_000_000, available: true }, t.user.auth)).body.error, 'gig_not_open');
    await post(ctx, `/api/admin/gigs/${g.id}/open`, {}, admin.auth);
    await ctx.db.execute('UPDATE gigs SET apply_by = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE id = ?', [g.id]);
    assert.equal((await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 1_000_000, available: true }, t.user.auth)).body.error, 'gig_not_open');
  });
});

describe('selecting and sending to the customer', () => {
  test('a gig posted from a Get Matched request fills that customer’s shortlist with quoted prices', async () => {
    const customer = await createUser(ctx, 'renter');
    const match = (await post(ctx, '/api/matches', {
      categories: ['choreographer'], eventType: 'wedding', eventDate: futureDate(30), city: 'Pune', style: 'Bollywood', mood: 'Fun',
    }, customer.auth)).body;
    const g = (await post(ctx, '/api/admin/gigs', gig({ matchRequestId: match.id }), admin.auth)).body;
    assert.equal(g.matchRequestId, match.id);

    const [a, b, c] = [await verifiedTalent('Farah'), await verifiedTalent('Gauri'), await verifiedTalent('Hari')];
    for (const [t, price] of [[a, 3_000_000], [b, 2_000_000], [c, 2_600_000]] as const) {
      assert.equal((await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: price, available: true }, t.user.auth)).status, 200);
    }
    const apps = (await get(ctx, `/api/admin/gigs/${g.id}`, admin.auth)).body.applications;
    assert.deepEqual(apps.map((x: { pricePaise: number }) => x.pricePaise), [2_000_000, 2_600_000, 3_000_000], 'cheapest first');
    const appOf = (talentId: number) => apps.find((x: { talent: { id: number } }) => x.talent.id === talentId).id;

    const sel = await post(ctx, `/api/admin/gigs/${g.id}/select`, {
      items: [{ applicationId: appOf(b.id), note: 'Best value' }, { applicationId: appOf(c.id) }],
    }, admin.auth);
    assert.equal(sel.status, 200, JSON.stringify(sel.body));
    assert.equal(sel.body.status, 'filled');
    const statuses = Object.fromEntries(sel.body.applications.map((x: { talent: { id: number }; status: string }) => [x.talent.id, x.status]));
    assert.deepEqual(statuses, { [a.id]: 'not_selected', [b.id]: 'shortlisted', [c.id]: 'shortlisted' });

    const view = await get(ctx, `/api/matches/${match.id}`, customer.auth);
    assert.equal(view.body.status, 'shortlisted');
    assert.deepEqual(view.body.shortlist.map((p: { talent: { id: number } }) => p.talent.id), [b.id, c.id]);
    assert.equal(view.body.shortlist[0].note, 'Best value · Quoted ₹20,000');
    assert.equal(view.body.shortlist[1].note, 'Quoted ₹26,000');
    assert.equal(view.body.shortlist[0].availabilityConfirmed, true);

    // Talent see the outcome.
    const gigsA = await get(ctx, '/api/gigs', a.user.auth);
    assert.equal(gigsA.body.items.find((x: { id: number }) => x.id === g.id).myApplication.status, 'not_selected');
  });

  test('at most 3; only current applications; cancelling marks applications not selected', async () => {
    const g = (await post(ctx, '/api/admin/gigs', gig(), admin.auth)).body;
    const ts = [await verifiedTalent('Ira'), await verifiedTalent('Jay'), await verifiedTalent('Kia'), await verifiedTalent('Lia')];
    for (const t of ts) await post(ctx, `/api/gigs/${g.id}/apply`, { pricePaise: 1_500_000, available: true }, t.user.auth);
    const apps = (await get(ctx, `/api/admin/gigs/${g.id}`, admin.auth)).body.applications;
    assert.equal((await post(ctx, `/api/admin/gigs/${g.id}/select`, { items: apps.map((x: { id: number }) => ({ applicationId: x.id })) }, admin.auth)).status, 400);

    await post(ctx, `/api/gigs/${g.id}/withdraw`, {}, ts[0].user.auth);
    const withdrawnApp = apps.find((x: { talent: { id: number } }) => x.talent.id === ts[0].id).id;
    assert.equal((await post(ctx, `/api/admin/gigs/${g.id}/select`, { items: [{ applicationId: withdrawnApp }] }, admin.auth)).body.error, 'bad_selection');

    const cancelled = await post(ctx, `/api/admin/gigs/${g.id}/cancel`, {}, admin.auth);
    assert.equal(cancelled.body.status, 'cancelled');
    assert.ok(cancelled.body.applications.filter((x: { status: string }) => x.status !== 'withdrawn').every((x: { status: string }) => x.status === 'not_selected'));
  });
});
