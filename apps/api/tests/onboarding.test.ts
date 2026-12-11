// Phase 2: talent self-onboarding (docs/product/elite-talent-business-rules.md, section 4) and the contact filter.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { TALENT_AGREEMENT_VERSION } from '@elite/shared';
import { findContactInfo } from '../src/utils/contactFilter';
import { createUser, get, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

const mine = {
  legalName: 'Neha Patwardhan',
  stageName: 'Neha Grooves',
  firstName: 'Neha',
  category: 'dancer',
  city: 'Pune',
  headline: 'Contemporary and hip-hop dancer for shows and shoots',
  bio: 'Trained for 8 years. Performed at 120+ events. Number of dancers in my crew: 4.',
  styles: 'Contemporary, hip-hop, Bollywood',
  languages: 'Marathi, Hindi, English',
  travelCities: [],
  eventTypes: ['stage_show', 'film_shoot'],
  startingPricePaise: 1_000_000,
  priceMaxPaise: 3_000_000,
  teamSize: 4,
  pastEvents: 'Annual day 2018-2024 for an IT company, college fests',
};
const accept = { acceptAgreement: true, agreementVersion: TALENT_AGREEMENT_VERSION };

async function newTalent(overrides: Record<string, unknown> = {}) {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/talent/me', { ...mine, ...overrides }, user.auth);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { user, profile: res.body };
}

describe('contact filter', () => {
  const blocked = [
    'Call me on 98765 43210',
    'reach me at +91-98765-43210',
    'mail neha.dance@gmail.com',
    'neha (at) gmail (dot) com',
    'see www.nehagrooves.in',
    'https://example.com/me',
    'follow @neha.grooves',
    'WhatsApp for rates',
    'DM me on Insta',
    'my mobile is below',
  ];
  for (const text of blocked) {
    test(`flags: ${text}`, () => assert.ok(findContactInfo(text), text));
  }
  const allowed = ['Performed 2018-2024 at 120+ events', 'Number of dancers: 4', 'Bollywood, hip-hop & contemporary', 'Rates from 10,000 per show'];
  for (const text of allowed) {
    test(`allows: ${text}`, () => assert.equal(findContactInfo(text), null, text));
  }
  test('the word "number" is flagged only when asked (chat)', () => {
    assert.equal(findContactInfo('send your number'), null);
    assert.ok(findContactInfo('send your number', { flagNumberWord: true }));
  });
});

describe('talent self-onboarding', () => {
  test('a user creates a draft; phone comes from their verified account; one profile per account', async () => {
    const { user, profile } = await newTalent();
    assert.equal(profile.status, 'draft');
    assert.equal(profile.canEdit, true);
    assert.equal(profile.teamSize, 4);
    assert.deepEqual(profile.travelCities, []);
    // Pune only for now: other cities are refused.
    assert.equal((await send(ctx, 'PATCH', '/api/talent/me', { travelCities: ['Mumbai'] }, user.auth)).status, 400);
    assert.ok(!profile.slug.includes('patwardhan'));

    const again = await post(ctx, '/api/talent/me', mine, user.auth);
    assert.equal(again.body.error, 'talent_profile_exists');

    const adminView = await get(ctx, `/api/admin/talent/${profile.id}`, admin.auth);
    assert.equal(adminView.body.account.id, user.id);
    assert.match(adminView.body.contactPhone, /^\+91\d{10}$/);
    assert.equal(adminView.body.contactPhone, adminView.body.account.phone);
  });

  test('cannot set a photo link, phone or consent; admins cannot become talent', async () => {
    const user = await createUser(ctx, 'renter');
    assert.equal((await post(ctx, '/api/talent/me', { ...mine, photoUrl: 'https://x.com/a.jpg' }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/talent/me', { ...mine, contactPhone: '9876543210' }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/talent/me', { ...mine, consent: true }, user.auth)).status, 400);
    const res = await post(ctx, '/api/talent/me', mine, admin.auth);
    assert.equal(res.body.error, 'admin_cannot_be_talent');
  });

  test('contact details in profile text are refused', async () => {
    const user = await createUser(ctx, 'renter');
    const res = await post(ctx, '/api/talent/me', { ...mine, bio: 'Book me on WhatsApp 98765 43210' }, user.auth);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'contact_details');
    const { user: u2 } = await newTalent();
    const upd = await send(ctx, 'PATCH', '/api/talent/me', { pastEvents: 'see instagram.com/neha' }, u2.auth);
    assert.equal(upd.body.error, 'contact_details');
  });

  test('submit needs the current agreement; then the profile is locked and in the admin queue', async () => {
    const { user, profile } = await newTalent();
    assert.equal((await post(ctx, '/api/talent/me/submit', { acceptAgreement: false, agreementVersion: TALENT_AGREEMENT_VERSION }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/talent/me/submit', { acceptAgreement: true, agreementVersion: 'old' }, user.auth)).status, 400);

    const sent = await post(ctx, '/api/talent/me/submit', accept, user.auth);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.status, 'submitted');
    assert.equal(sent.body.canEdit, false);
    assert.equal(sent.body.agreementVersion, TALENT_AGREEMENT_VERSION);

    const locked = await send(ctx, 'PATCH', '/api/talent/me', { headline: 'New headline here' }, user.auth);
    assert.equal(locked.body.error, 'profile_locked');

    const queue = await get(ctx, '/api/admin/talent?status=submitted', admin.auth);
    const item = queue.body.items.find((t: { id: number }) => t.id === profile.id);
    assert.ok(item);
    assert.ok(item.consentAt && item.agreementAcceptedAt, 'accepting the agreement records consent');
  });

  test('incomplete profiles cannot be submitted', async () => {
    const { user } = await newTalent({ bio: null, styles: null });
    const res = await post(ctx, '/api/talent/me/submit', accept, user.auth);
    assert.equal(res.body.error, 'profile_incomplete');
  });

  test('changes requested -> talent edits and resubmits; reason is shown to them', async () => {
    const { user, profile } = await newTalent();
    await post(ctx, '/api/talent/me/submit', accept, user.auth);
    await post(ctx, `/api/admin/talent/${profile.id}/request_changes`, { reason: 'Add your Bollywood style details' }, admin.auth);

    const me = await get(ctx, '/api/talent/me', user.auth);
    assert.equal(me.body.profile.status, 'changes_requested');
    assert.equal(me.body.profile.statusReason, 'Add your Bollywood style details');
    assert.equal(me.body.profile.canEdit, true);
    assert.equal((await send(ctx, 'PATCH', '/api/talent/me', { styles: 'Bollywood, semi-classical' }, user.auth)).status, 200);
    assert.equal((await post(ctx, '/api/talent/me/submit', accept, user.auth)).body.status, 'submitted');
  });

  test('rejected talent waits 30 days; blocked talent can never resubmit', async () => {
    const { user, profile } = await newTalent();
    await post(ctx, '/api/talent/me/submit', accept, user.auth);
    await post(ctx, `/api/admin/talent/${profile.id}/reject`, { reason: 'ID does not match' }, admin.auth);
    const tooSoon = await post(ctx, '/api/talent/me/submit', accept, user.auth);
    assert.equal(tooSoon.body.error, 'reapply_too_soon');
    assert.equal((await get(ctx, '/api/talent/me', user.auth)).body.profile.canSubmit, false);

    // 31 days later.
    await ctx.db.execute('UPDATE talent_profiles SET status_changed_at = UTC_TIMESTAMP() - INTERVAL 31 DAY WHERE id = ?', [profile.id]);
    assert.equal((await post(ctx, '/api/talent/me/submit', accept, user.auth)).body.status, 'submitted');

    await post(ctx, `/api/admin/talent/${profile.id}/block`, { reason: 'Fake documents' }, admin.auth);
    const blocked = await post(ctx, '/api/talent/me/submit', accept, user.auth);
    assert.equal(blocked.body.error, 'cannot_submit');
    assert.equal((await send(ctx, 'PATCH', '/api/talent/me', { headline: 'Trying again here' }, user.auth)).body.error, 'profile_locked');
  });

  test('each talent sees only their own profile; public pages show no private data', async () => {
    const a = await newTalent();
    const b = await newTalent({ stageName: null, firstName: 'Bhavna', legalName: 'Bhavna Ghorpade' });
    assert.equal((await get(ctx, '/api/talent/me', a.user.auth)).body.profile.id, a.profile.id);
    assert.equal((await get(ctx, '/api/talent/me', b.user.auth)).body.profile.id, b.profile.id);
    assert.equal((await get(ctx, '/api/talent/me', (await createUser(ctx, 'renter')).auth)).body.profile, null);
    assert.equal((await get(ctx, '/api/talent/me')).status, 401);

    // Admin verifies b and gives ID Verified: public data has the new fields but nothing private.
    await post(ctx, '/api/talent/me/submit', accept, b.user.auth);
    await post(ctx, `/api/admin/talent/${b.profile.id}/verify`, {}, admin.auth);
    await post(ctx, `/api/admin/talent/${b.profile.id}/kyc`, { decision: 'approve', reason: 'Checked', idType: 'pan', idLast4: '4321' }, admin.auth);
    await send(ctx, 'PUT', `/api/admin/talent/${b.profile.id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
    const pub = await get(ctx, `/api/talent/${b.profile.slug}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.teamSize, 4);
    assert.equal(pub.body.styles, mine.styles);
    const text = JSON.stringify(pub.body);
    for (const secret of ['Ghorpade', '+91', 'agreement', 'legalName', 'account']) assert.ok(!text.includes(secret), secret);
  });
});

test('a talent named "Join" never takes the /talent/join page address', async () => {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/talent/me', { ...mine, stageName: null, firstName: 'Join' }, user.auth);
  assert.equal(res.status, 201);
  assert.notEqual(res.body.slug, 'join');
  assert.match(res.body.slug, /^join-[0-9a-f]{6}$/);
});
