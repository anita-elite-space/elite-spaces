// Elite Talent (docs/product/elite-talent-business-rules.md): verification flow, badges,
// golden rule (no direct contact), public search and "I'm interested" enquiries.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createUser, futureDate, get, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Awaited<ReturnType<typeof createUser>>;

before(async () => {
  ctx = await startTestApp();
  admin = await createUser(ctx, 'admin');
});
after(async () => {
  await ctx.close();
});

const profile = {
  legalName: 'Riya Sharmavarkar',
  stageName: 'DJ Riya Beats',
  firstName: 'Riya',
  category: 'choreographer',
  city: 'Pune',
  headline: 'Bollywood and sangeet choreographer',
  bio: '10 years choreographing weddings and music videos.',
  experienceYears: 10,
  languages: 'Hindi, English, Marathi',
  eventTypes: ['wedding', 'music_video', 'wedding'],
  startingPricePaise: 1_500_000,
  resumeUrl: 'https://example.com/riya-resume.pdf',
  contactPhone: '9876501234',
  contactEmail: 'riya@example.com',
  consent: true,
};

const SECRETS = ['Sharmavarkar', '9876501234', 'riya@example.com', 'riya-resume.pdf', 'youtube.com', 'instagram.com'];

const act = (id: number, action: string, reason?: string) =>
  post(ctx, `/api/admin/talent/${id}/${action}`, reason ? { reason } : {}, admin.auth);

/** Creates, verifies and gives the ✅ ID Verified badge, so the profile is public. Returns the admin view. */
async function publicProfile(overrides: Record<string, unknown> = {}) {
  const created = await post(ctx, '/api/admin/talent', { ...profile, ...overrides }, admin.auth);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  assert.equal((await act(id, 'submit')).status, 200);
  assert.equal((await act(id, 'verify')).status, 200);
  // ID checked offline by the admin (no uploads for admin-created profiles).
  assert.equal((await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'Checked in person', idType: 'pan', idLast4: '1234' }, admin.auth)).status, 200);
  const badged = await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'id_verified', reason: 'Aadhaar and selfie match' }, admin.auth);
  assert.equal(badged.status, 200, JSON.stringify(badged.body));
  return badged.body;
}

describe('verification flow and badges (admin)', () => {
  test('draft -> submitted -> under review -> verified; still hidden until ID Verified', async () => {
    const created = await post(ctx, '/api/admin/talent', profile, admin.auth);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const t = created.body;
    assert.equal(t.status, 'draft');
    assert.equal(t.badge, 'basic');
    assert.equal(t.legalName, 'Riya Sharmavarkar');
    assert.ok(!t.slug.includes('sharmavarkar'), 'the URL must not contain the surname');

    assert.equal((await act(t.id, 'submit')).body.status, 'submitted');
    assert.equal((await act(t.id, 'start_review')).body.status, 'under_review');
    assert.equal((await act(t.id, 'verify')).body.status, 'verified');

    // Verified but only the Basic badge: not shown to customers.
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 404);
    // A badge needs its checks first.
    const early = await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'ID looked fine' }, admin.auth);
    assert.equal(early.body.error, 'badge_requirements');
    await post(ctx, `/api/admin/talent/${t.id}/kyc`, { decision: 'approve', reason: 'Checked in person', idType: 'pan', idLast4: '9876' }, admin.auth);
    const badged = await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'id_verified', reason: 'PAN and selfie match' }, admin.auth);
    assert.equal(badged.body.badge, 'id_verified');
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 200);

    // Badge changes need a reason and are audited.
    assert.equal((await send(ctx, 'PUT', `/api/admin/talent/${t.id}/badge`, { badge: 'elite' }, admin.auth)).status, 400);
    const [rows] = (await ctx.db.query("SELECT meta FROM audit_log WHERE action = 'talent_badge' AND entity_id = ?", [t.id])) as any;
    assert.equal(rows.length, 1);
  });

  test('reject, request changes, suspend and block need a reason; blocked is final', async () => {
    const created = await post(ctx, '/api/admin/talent', profile, admin.auth);
    const id = created.body.id;
    await act(id, 'submit');
    assert.equal((await act(id, 'reject')).status, 400);
    const rejected = await act(id, 'reject', 'ID photo does not match selfie');
    assert.equal(rejected.body.status, 'rejected');
    assert.equal(rejected.body.statusReason, 'ID photo does not match selfie');

    await act(id, 'submit');
    assert.equal((await act(id, 'request_changes', 'Add a 60-second audition')).body.status, 'changes_requested');
    await act(id, 'submit');
    await act(id, 'verify');
    assert.equal((await act(id, 'suspend', 'Late cancellation x2')).body.status, 'suspended');
    assert.equal((await act(id, 'reinstate')).body.status, 'verified');
    assert.equal((await act(id, 'block', 'Took a customer off-platform')).body.status, 'blocked');
    const after = await act(id, 'submit');
    assert.equal(after.status, 409, 'a blocked talent cannot come back');
  });

  test('cannot verify without consent; withdrawing consent suspends a live profile', async () => {
    const created = await post(ctx, '/api/admin/talent', { ...profile, consent: false }, admin.auth);
    await act(created.body.id, 'submit');
    const res = await act(created.body.id, 'verify');
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'consent_required');

    const live = await publicProfile();
    const withdrawn = await send(ctx, 'PATCH', `/api/admin/talent/${live.id}`, { consent: false }, admin.auth);
    assert.equal(withdrawn.body.status, 'suspended');
    assert.equal((await get(ctx, `/api/talent/${live.slug}`)).status, 404);
  });

  test('first name must be one word; talent launches in Pune only; links must be https', async () => {
    assert.equal((await post(ctx, '/api/admin/talent', { ...profile, firstName: 'Riya Sharma' }, admin.auth)).status, 400);
    assert.equal((await post(ctx, '/api/admin/talent', { ...profile, city: 'Mumbai' }, admin.auth)).status, 400);
    assert.equal((await post(ctx, '/api/admin/talent', { ...profile, resumeUrl: 'http://x.com/cv.pdf' }, admin.auth)).status, 400);
    // Photo links are gone: photos are uploaded and watermarked instead.
    assert.equal((await post(ctx, '/api/admin/talent', { ...profile, photoUrl: 'https://x.com/a.jpg' }, admin.auth)).status, 400);
  });

  test('only admins with talent.manage can manage talent and enquiries', async () => {
    const other = await createUser(ctx, 'admin', ['studios.manage']);
    assert.equal((await get(ctx, '/api/admin/talent', other.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/enquiries', other.auth)).status, 403);
    const renter = await createUser(ctx, 'renter');
    assert.equal((await post(ctx, '/api/admin/talent', profile, renter.auth)).status, 403);
  });
});

describe('golden rule: no direct contact on public endpoints', () => {
  test('public search and profile never include surname, contact, resume or video links', async () => {
    const t = await publicProfile();
    await send(ctx, 'PUT', `/api/admin/talent/${t.id}/videos`, {
      videos: [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { url: 'https://www.instagram.com/reel/abc/' }],
    }, admin.auth);

    const detail = await get(ctx, `/api/talent/${t.slug}`);
    const list = await get(ctx, '/api/talent');
    assert.equal(detail.status, 200);
    const text = JSON.stringify([detail.body, list.body]);
    for (const secret of SECRETS) assert.ok(!text.includes(secret), `public data must not contain "${secret}"`);
    assert.equal(detail.body.stageName, 'DJ Riya Beats');
    assert.equal(detail.body.firstName, 'Riya');
    for (const key of ['legalName', 'name', 'resumeUrl', 'videos', 'contactPhone', 'contactEmail', 'status']) {
      assert.equal(detail.body[key], undefined, `public profile must not have "${key}"`);
    }

    // Searching by surname must not find (and so reveal) the profile.
    assert.ok(!(await get(ctx, '/api/talent?q=Sharmavarkar')).body.items.some((x: { id: number }) => x.id === t.id));
    assert.ok((await get(ctx, '/api/talent?q=Beats')).body.items.some((x: { id: number }) => x.id === t.id));
  });
});

describe('public talent search', () => {
  test('filters by category and event type; Elite and Pro rank first', async () => {
    const choreo = await publicProfile();
    const singer = await publicProfile({ stageName: null, firstName: 'Arjun', legalName: 'Arjun Rao', category: 'singer', eventTypes: ['corporate'] });
    // Elite needs audition, social and booking history (covered in verification tests); set directly for ranking.
    await ctx.db.execute("UPDATE talent_profiles SET badge = 'elite' WHERE id = ?", [singer.id]);

    const bySinger = await get(ctx, '/api/talent?category=singer');
    assert.ok(bySinger.body.items.some((t: { id: number }) => t.id === singer.id));
    assert.ok(!bySinger.body.items.some((t: { id: number }) => t.id === choreo.id));
    const byEvent = await get(ctx, '/api/talent?eventType=music_video');
    assert.ok(byEvent.body.items.some((t: { id: number }) => t.id === choreo.id));
    assert.ok(!byEvent.body.items.some((t: { id: number }) => t.id === singer.id));

    const all = (await get(ctx, '/api/talent')).body.items;
    assert.equal(all[0].badge, 'elite');
    assert.equal((await get(ctx, '/api/talent?city=Mumbai')).status, 400);
  });

  test('suspended profiles disappear from search', async () => {
    const t = await publicProfile({ stageName: null, firstName: 'Hidden' });
    await act(t.id, 'suspend', 'Complaint under review');
    assert.equal((await get(ctx, `/api/talent/${t.slug}`)).status, 404);
    assert.ok(!(await get(ctx, '/api/talent')).body.items.some((x: { id: number }) => x.id === t.id));
  });
});

describe("I'm interested", () => {
  const enquiry = {
    eventType: 'wedding',
    eventDate: futureDate(30),
    eventTime: '18:30',
    durationMinutes: 180,
    city: 'Pune',
    venue: 'Lawns, Baner',
    guests: 200,
    budgetPaise: 5_000_000,
    message: 'Sangeet for 200 guests',
  };

  test('needs sign-in; the admin sees full details and the customer phone; one per talent per day', async () => {
    const t = await publicProfile({ stageName: null, firstName: 'Enquiry' });
    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, enquiry)).status, 401);

    const user = await createUser(ctx, 'renter');
    const sent = await post(ctx, `/api/talent/${t.slug}/interest`, enquiry, user.auth);
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const again = await post(ctx, `/api/talent/${t.slug}/interest`, enquiry, user.auth);
    assert.equal(again.body.error, 'already_enquired');

    const inbox = await get(ctx, '/api/admin/enquiries?status=new', admin.auth);
    const e = inbox.body.items.find((x: { id: number }) => x.id === sent.body.id);
    assert.ok(e);
    assert.deepEqual(
      { date: e.eventDate, time: e.eventTime, mins: e.durationMinutes, venue: e.venue, guests: e.guests, budget: e.budgetPaise },
      { date: enquiry.eventDate, time: '18:30', mins: 180, venue: 'Lawns, Baner', guests: 200, budget: 5_000_000 },
    );
    assert.equal(e.talent.displayName, 'Enquiry');
    assert.match(e.user.phone, /^\+91\d{10}$/);

    const done = await send(ctx, 'PATCH', `/api/admin/enquiries/${sent.body.id}`, { status: 'contacted', adminNote: 'Called' }, admin.auth);
    assert.equal(done.body.status, 'contacted');
    assert.ok((await get(ctx, '/api/admin/dashboard', admin.auth)).body.publishedTalent >= 1);
  });

  test('date, time, duration and city are required; past dates and hidden profiles are refused', async () => {
    const user = await createUser(ctx, 'renter');
    const t = await publicProfile({ stageName: null, firstName: 'Checks' });
    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, { eventType: 'corporate' }, user.auth)).status, 400);
    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, { ...enquiry, eventDate: '2020-01-01' }, user.auth)).status, 400);
    await act(t.id, 'suspend', 'Paused');
    assert.equal((await post(ctx, `/api/talent/${t.slug}/interest`, enquiry, user.auth)).status, 404);
  });
});
