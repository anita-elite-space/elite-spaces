// Get Matched (rules section 20): brief -> shortlist of up to 3 within 6 working hours -> pick (enquiry) or more options.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingHours } from '../src/utils/workingHours';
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

/** India time "YYYY-MM-DD HH:MM" -> Date (UTC). */
const ist = (s: string) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const asIst = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ');

describe('working hours (every day 9 am to 9 pm, India time)', () => {
  test('within the day', () => assert.equal(asIst(addWorkingHours(ist('2027-01-10 10:00'), 6)), '2027-01-10 16:00'));
  test('runs over into the next morning', () => assert.equal(asIst(addWorkingHours(ist('2027-01-10 20:00'), 6)), '2027-01-11 14:00'));
  test('before opening starts at 9 am', () => assert.equal(asIst(addWorkingHours(ist('2027-01-10 06:30'), 6)), '2027-01-10 15:00'));
  test('after closing starts next morning', () => assert.equal(asIst(addWorkingHours(ist('2027-01-10 23:15'), 6)), '2027-01-11 15:00'));
  test('closed days are skipped (Mon-Sat calendar)', () =>
    assert.equal(asIst(addWorkingHours(ist('2027-01-09 18:00'), 6, { openHour: 10, closeHour: 19, days: [1, 2, 3, 4, 5, 6] })), '2027-01-11 15:00'));
});

const talentBase = {
  category: 'choreographer',
  city: 'Pune',
  headline: 'Sangeet and Bollywood choreographer',
  bio: 'Sangeet specialist.',
  eventTypes: ['wedding'],
  consent: true,
};

/** An admin-created, verified, ID Verified talent (visible to customers). */
async function publicTalent(firstName: string) {
  const created = await post(ctx, '/api/admin/talent', { ...talentBase, legalName: `${firstName} Surnameabc`, firstName }, admin.auth);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  await post(ctx, `/api/admin/talent/${id}/submit`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${id}/verify`, {}, admin.auth);
  await post(ctx, `/api/admin/talent/${id}/kyc`, { decision: 'approve', reason: 'Checked in person', idType: 'pan', idLast4: '1234' }, admin.auth);
  await send(ctx, 'PUT', `/api/admin/talent/${id}/badge`, { badge: 'id_verified', reason: 'ID checked' }, admin.auth);
  // Safety rule: an emergency contact before getting work (admins add it for profiles they created).
  await send(ctx, 'PUT', `/api/admin/talent/${id}/emergency-contacts`, { contacts: [{ name: 'Manager', relation: 'Manager', phone: randomPhone() }] }, admin.auth);
  return created.body as { id: number; slug: string };
}

const brief = () => ({
  categories: ['choreographer', 'dj'],
  eventType: 'wedding',
  eventDate: futureDate(40),
  eventTime: '19:00',
  durationMinutes: 180,
  city: 'Pune',
  venue: 'Lawns in Baner',
  guests: 250,
  budgetMinPaise: 2_000_000,
  budgetMaxPaise: 5_000_000,
  style: 'Bollywood, high energy',
  mood: 'Fun and glamorous',
  notes: 'Family sangeet, 4 rehearsals',
});

describe('Get Matched', () => {
  test('customer sends a brief: needs sign-in, a 6-working-hour promise, no contact details, max 3 open', async () => {
    assert.equal((await post(ctx, '/api/matches', brief())).status, 401);
    const user = await createUser(ctx, 'renter');
    const res = await post(ctx, '/api/matches', brief(), user.auth);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.status, 'new');
    assert.deepEqual(res.body.categories, ['choreographer', 'dj']);
    const expected = addWorkingHours(new Date(), 6).getTime();
    assert.ok(Math.abs(new Date(res.body.dueAt).getTime() - expected) < 60_000, 'due 6 working hours from now');

    const leak = await post(ctx, '/api/matches', { ...brief(), notes: 'WhatsApp me on 98765 43210' }, user.auth);
    assert.equal(leak.body.error, 'contact_details');
    assert.equal((await post(ctx, '/api/matches', { ...brief(), eventDate: '2020-01-01' }, user.auth)).status, 400);
    assert.equal((await post(ctx, '/api/matches', { ...brief(), categories: [] }, user.auth)).status, 400);

    await post(ctx, '/api/matches', brief(), user.auth);
    await post(ctx, '/api/matches', brief(), user.auth);
    assert.equal((await post(ctx, '/api/matches', brief(), user.auth)).body.error, 'too_many_requests');
  });

  test('admin shortlists up to 3 public talents; customer sees only public data; picking creates an enquiry', async () => {
    const user = await createUser(ctx, 'renter');
    const req = (await post(ctx, '/api/matches', brief(), user.auth)).body;
    const [a, b, c, d] = [await publicTalent('Anaya'), await publicTalent('Bhavin'), await publicTalent('Chirag'), await publicTalent('Dia')];

    const inbox = await get(ctx, '/api/admin/matches?status=new', admin.auth);
    const item = inbox.body.items.find((x: { id: number }) => x.id === req.id);
    assert.ok(item);
    assert.match(item.customer.phone, /^\+91\d{10}$/, 'our team sees the customer number to call');
    assert.ok((await get(ctx, '/api/admin/dashboard', admin.auth)).body.openMatches >= 1);

    const four = await send(ctx, 'PUT', `/api/admin/matches/${req.id}/shortlist`, { items: [a, b, c, d].map((t) => ({ talentId: t.id })) }, admin.auth);
    assert.equal(four.status, 400, 'at most 3');
    const sent = await send(ctx, 'PUT', `/api/admin/matches/${req.id}/shortlist`, {
      items: [
        { talentId: a.id, note: 'Sangeet specialist, free on your date', availabilityConfirmed: true },
        { talentId: b.id, note: 'Great with families' },
        { talentId: c.id },
      ],
    }, admin.auth);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.status, 'shortlisted');

    const mine = await get(ctx, `/api/matches/${req.id}`, user.auth);
    assert.equal(mine.body.shortlist.length, 3);
    assert.equal(mine.body.shortlist[0].note, 'Sangeet specialist, free on your date');
    assert.equal(mine.body.shortlist[0].availabilityConfirmed, true);
    const text = JSON.stringify(mine.body);
    assert.ok(!text.includes('Surnameabc'), 'no surnames in the customer view');
    assert.ok(!text.includes('legalName') && !text.includes('contactPhone'));

    // Someone else cannot see or act on it.
    const other = await createUser(ctx, 'renter');
    assert.equal((await get(ctx, `/api/matches/${req.id}`, other.auth)).status, 404);
    assert.equal((await post(ctx, `/api/matches/${req.id}/pick`, { talentId: a.id }, other.auth)).status, 404);

    assert.equal((await post(ctx, `/api/matches/${req.id}/pick`, { talentId: d.id }, user.auth)).body.error, 'not_in_shortlist');
    const picked = await post(ctx, `/api/matches/${req.id}/pick`, { talentId: b.id }, user.auth);
    assert.equal(picked.status, 200, JSON.stringify(picked.body));
    assert.equal(picked.body.status, 'picked');
    assert.equal(picked.body.pickedTalentId, b.id);

    const enquiries = await get(ctx, '/api/admin/enquiries?status=new', admin.auth);
    const enq = enquiries.body.items.find((e: { talent: { id: number }; user: { id: number } }) => e.talent.id === b.id && e.user.id === user.id);
    assert.ok(enq, 'the pick became a normal enquiry');
    assert.equal(enq.eventDate, brief().eventDate);
    assert.equal(enq.guests, 250);
    assert.match(enq.message, new RegExp(`Get Matched request #${req.id}`));
  });

  test('"other options" sends it back with a new promise; a paused talent cannot be picked; cancel and close', async () => {
    const user = await createUser(ctx, 'renter');
    const req = (await post(ctx, '/api/matches', brief(), user.auth)).body;
    const e = await publicTalent('Esha');
    await send(ctx, 'PUT', `/api/admin/matches/${req.id}/shortlist`, { items: [{ talentId: e.id }] }, admin.auth);

    const more = await post(ctx, `/api/matches/${req.id}/more`, { comment: 'Looking for someone with more wedding experience' }, user.auth);
    assert.equal(more.body.status, 'more_requested');
    assert.equal(more.body.customerComment, 'Looking for someone with more wedding experience');

    // New shortlist, then the talent is paused before the customer picks.
    await send(ctx, 'PUT', `/api/admin/matches/${req.id}/shortlist`, { items: [{ talentId: e.id }] }, admin.auth);
    await post(ctx, `/api/admin/talent/${e.id}/suspend`, { reason: 'Unavailable this month' }, admin.auth);
    const view = await get(ctx, `/api/matches/${req.id}`, user.auth);
    assert.equal(view.body.shortlist[0].available, false);
    assert.equal(view.body.shortlist[0].talent, null);
    assert.equal((await post(ctx, `/api/matches/${req.id}/pick`, { talentId: e.id }, user.auth)).body.error, 'not_in_shortlist');

    // Only public talents can be shortlisted.
    assert.equal((await send(ctx, 'PUT', `/api/admin/matches/${req.id}/shortlist`, { items: [{ talentId: e.id }] }, admin.auth)).body.error, 'talent_not_public');

    const cancelled = await post(ctx, `/api/matches/${req.id}/cancel`, {}, user.auth);
    assert.equal(cancelled.body.status, 'cancelled');
    assert.equal((await post(ctx, `/api/matches/${req.id}/cancel`, {}, user.auth)).body.error, 'match_finished');

    const req2 = (await post(ctx, '/api/matches', brief(), user.auth)).body;
    const closed = await post(ctx, `/api/admin/matches/${req2.id}/close`, { reason: 'No talent free on that date' }, admin.auth);
    assert.equal(closed.body.status, 'closed');
    assert.equal((await get(ctx, `/api/matches/${req2.id}`, user.auth)).body.adminNote, 'No talent free on that date');
  });

  test('overdue requests are flagged for the admin; only talent.manage admins see the inbox', async () => {
    const user = await createUser(ctx, 'renter');
    const req = (await post(ctx, '/api/matches', brief(), user.auth)).body;
    await ctx.db.execute('UPDATE match_requests SET due_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = ?', [req.id]);
    const one = await get(ctx, `/api/admin/matches/${req.id}`, admin.auth);
    assert.equal(one.body.overdue, true);
    assert.ok((await get(ctx, '/api/admin/dashboard', admin.auth)).body.overdueMatches >= 1);

    const other = await createUser(ctx, 'admin', ['studios.manage']);
    assert.equal((await get(ctx, '/api/admin/matches', other.auth)).status, 403);
  });
});
