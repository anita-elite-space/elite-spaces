// Audit history: owners see their own spaces, bookings and payouts (no staff names, prices or amounts);
// the full Audit log is only for admins with "Manage admins"; space admins see the activity of a space.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, futureDate, get, istIso, post, send, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
before(async () => {
  ctx = await startTestApp();
});
after(async () => {
  await ctx.close();
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
async function newOwner(name: string) {
  const user = await createUser(ctx, 'renter');
  const res = await post(ctx, '/api/owner/onboard', { name }, user.auth);
  return { id: user.id, auth: bearer(res.body.accessToken) };
}

describe('audit history', () => {
  test('owners see only their own activity, without staff names, prices or amounts', async () => {
    const boss = await createUser(ctx, 'admin');
    await ctx.db.execute("UPDATE users SET name = 'Priya Staffname' WHERE id = ?", [boss.id]);
    const owner = await newOwner('Kiran Owner');
    const other = await newOwner('Other Owner');
    // Drafts first: owners change a space only while it is a draft.
    const space = await createSpace(ctx, owner.id, { name: 'Activity Test Space', status: 'draft' });
    const otherSpace = await createSpace(ctx, other.id, { name: 'Not Mine Space', status: 'draft' });

    // Owner edits; admin changes prices (hidden from owners) and suspends.
    const week = Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: '08:00', close: '21:00' }));
    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${space.id}/hours`, { hours: week }, owner.auth)).status, 200);
    assert.equal((await send(ctx, 'PUT', `/api/owner/spaces/${otherSpace.id}/hours`, { hours: week }, other.auth)).status, 200);
    await ctx.db.execute("UPDATE spaces SET status = 'verified' WHERE id IN (?, ?)", [space.id, otherSpace.id]);
    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${space.id}/prices`, { prices: [{ slot: 'evening', pricePaise: 99_000 }] }, boss.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/suspend`, { reason: 'Checking a complaint' }, boss.auth)).status, 200);
    assert.equal((await post(ctx, `/api/admin/spaces/${space.id}/unsuspend`, {}, boss.auth)).status, 200);

    // A customer books and pays (system step), then the owner's booking shows up with its code only.
    const renter = await createUser(ctx);
    const held = await post(ctx, '/api/bookings/hold', { acceptDamageTerms: true, spaceId: space.id, startsAt: istIso(futureDate(6), '10:00'), durationMinutes: 60 }, renter.auth);
    assert.equal(held.status, 201, JSON.stringify(held.body));
    assert.equal((await post(ctx, '/api/payments/simulate', { bookingId: held.body.id }, renter.auth)).status, 200);

    const res = await get(ctx, '/api/owner/activity', owner.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const items: { who: string; text: string; type: string; spaceName: string | null; bookingCode: string | null }[] = res.body.items;
    assert.ok(items.some((i) => i.who === 'you' && i.text === 'Updated opening hours'));
    assert.ok(items.some((i) => i.who === 'team' && i.text === 'Suspended the space'));
    assert.ok(items.some((i) => i.who === 'team' && i.text === 'Made the space live again'));
    const paid = items.find((i) => i.type === 'booking');
    assert.ok(paid && paid.who === 'system' && /^ES-[0-9A-F]{6}$/.test(paid.bookingCode ?? ''));
    assert.ok(!items.some((i) => i.text === 'Changed customer prices'), 'customer price changes are hidden');
    assert.ok(!items.some((i) => i.spaceName === 'Not Mine Space'), 'only my spaces');
    const raw = JSON.stringify(res.body);
    for (const leak of ['Priya', '99000', 'amount', 'Paise', 'meta', 'Checking a complaint']) assert.ok(!raw.includes(leak), `no ${leak}`);

    // Filters.
    const onlyBookings = (await get(ctx, '/api/owner/activity?type=booking', owner.auth)).body.items;
    assert.ok(onlyBookings.length > 0 && onlyBookings.every((i: { type: string }) => i.type === 'booking'));
    const bySpace = (await get(ctx, `/api/owner/activity?spaceId=${otherSpace.id}`, owner.auth)).body.items;
    assert.equal(bySpace.length, 0, 'filtering by someone else\'s space shows nothing');
    assert.equal((await get(ctx, '/api/owner/activity', renter.auth)).status, 403, 'owners only');
  });

  test('the full Audit log is only for admins with Manage admins; space admins see a space\'s activity', async () => {
    const boss = await createUser(ctx, 'admin');
    await ctx.db.execute("UPDATE users SET name = 'Audit Boss' WHERE id = ?", [boss.id]);
    const reviewer = await createUser(ctx, 'admin', ['studios.review']);
    const owner = await newOwner('Lata Owner');
    const space = await createSpace(ctx, owner.id, { name: '=Formula Space' });
    assert.equal((await send(ctx, 'PUT', `/api/admin/spaces/${space.id}/prices`, { prices: [{ slot: 'morning', pricePaise: 55_000 }] }, boss.auth)).status, 200);

    assert.equal((await get(ctx, '/api/admin/audit', reviewer.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/audit', owner.auth)).status, 403);
    assert.equal((await get(ctx, '/api/admin/audit/export.csv', reviewer.auth)).status, 403);

    const all = await get(ctx, `/api/admin/audit?area=spaces&action=space_prices&who=Audit%20Boss`, boss.auth);
    assert.equal(all.status, 200, JSON.stringify(all.body));
    const entry = all.body.items.find((e: { entityId: number }) => e.entityId === space.id);
    assert.ok(entry);
    assert.equal(entry.label, 'Changed customer prices');
    assert.equal(entry.actor.name, 'Audit Boss');
    assert.equal(entry.subject, '=Formula Space');
    assert.equal(entry.link, `/admin/studios/${space.id}`);
    assert.deepEqual(entry.meta, { prices: { morning: 55_000 } });
    assert.equal((await get(ctx, '/api/admin/audit?area=nope', boss.auth)).status, 400);

    const csv = await fetch(`${ctx.baseUrl}/api/admin/audit/export.csv?entity=space&entityId=${space.id}`, { headers: boss.auth });
    assert.equal(csv.status, 200);
    const text = await csv.text();
    assert.match(text, /^"Time \(IST\)","Who","Role","Action"/);
    assert.ok(text.includes(`"'=Formula Space"`), 'spreadsheet formulas are neutralised');

    const activity = await get(ctx, `/api/admin/spaces/${space.id}/activity`, reviewer.auth);
    assert.equal(activity.status, 200);
    assert.ok(activity.body.items.some((e: { action: string }) => e.action === 'space_prices'));
    assert.ok(activity.body.items.every((e: { entityId: number }) => e.entityId === space.id));
  });
});
