// Pincodes: the official list (Pune, Mumbai, Bengaluru; the rest of India by CSV import), areas with their pincodes, the space form's pincode -> city and area, the
// pincode needed before "Send for review", and searching by pincode.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpace, createUser, get, post, send, sendForReview, setOwnerRates, startTestApp, testJpeg, uploadSpacePhotos, type TestContext } from './helpers';
import { parseCsv, pincodeRowsFromCsv } from '../src/utils/pincodeImport';

let ctx: TestContext;
before(async () => {
  ctx = await startTestApp();
});
after(async () => {
  await ctx.close();
});

describe('pincodes', () => {
  test('a pincode gives the city and the areas we list there; unknown or uncovered pincodes are clear', async () => {
    const baner = await get(ctx, '/api/localities/pincode/411045');
    assert.equal(baner.status, 200);
    assert.equal(baner.body.city, 'Pune');
    assert.deepEqual(baner.body.areas.map((a: { name: string }) => a.name), ['Baner']);
    const wakad = await get(ctx, '/api/localities/pincode/411057');
    assert.equal(wakad.status, 200, 'an official Pune pincode');
    assert.deepEqual(wakad.body.areas, [], 'no area of ours yet');
    assert.equal(wakad.body.suggestedArea, 'Maan', 'the main post office is suggested (owners can change it)');
    assert.equal(baner.body.suggestedArea, 'Baner', 'our area first');
    assert.match(wakad.body.postOffices, /Wakad/);
    assert.equal((await get(ctx, '/api/localities/pincode/110001')).body.error, 'unknown_pincode', 'Delhi is not loaded in the test database');
    assert.equal((await get(ctx, '/api/localities/pincode/41104')).status, 400);
  });

  test('pincodes of any city give their city and a suggested area', async () => {
    const mumbai = await get(ctx, '/api/localities/pincode/400001');
    assert.equal(mumbai.status, 200);
    assert.equal(mumbai.body.city, 'Mumbai');
    assert.equal(mumbai.body.suggestedArea, 'Mumbai', 'GPO suffix removed');
    const blr = await get(ctx, '/api/localities/pincode/560001');
    assert.equal(blr.body.city, 'Bengaluru');
    await ctx.db.query(
      "INSERT INTO pincodes (pincode, city, district, state, post_offices) VALUES ('110001', 'New Delhi', 'NEW DELHI', 'DELHI', 'Connaught Place') ON DUPLICATE KEY UPDATE city = VALUES(city)",
    );
    try {
      const delhi = await get(ctx, '/api/localities/pincode/110001');
      assert.equal(delhi.status, 200);
      assert.equal(delhi.body.city, 'New Delhi');
      assert.deepEqual(delhi.body.areas, []);
      assert.equal(delhi.body.suggestedArea, 'Connaught Place');
    } finally {
      await ctx.db.query("DELETE FROM pincodes WHERE pincode = '110001'");
    }
  });

  test('the India Post CSV import groups offices by pincode and maps districts to our cities', () => {
    const csv = [
      'circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude',
      'Maharashtra Circle,Pune,Pune City West,Wakad B.O,411057,BO,Delivery,PUNE,MAHARASHTRA,NA,NA',
      'Maharashtra Circle,Pune,Pune City West,Hinjewadi S.O,411057,SO,Delivery,PUNE,MAHARASHTRA,NA,NA',
      'Karnataka Circle,Bangalore,"Bangalore East, Division",Indiranagar S.O,560038,SO,Delivery,BANGALORE URBAN,KARNATAKA,NA,NA',
      'Delhi Circle,Delhi,New Delhi Central,Connaught Place S.O,110001,SO,Delivery,NEW DELHI,DELHI,NA,NA',
      'bad,row,,,12,,,,,,',
    ].join('\r\n');
    assert.equal(parseCsv(csv)[3]![2], 'Bangalore East, Division', 'quoted comma');
    const rows = pincodeRowsFromCsv(csv);
    assert.deepEqual(rows.map((r) => [r.pincode, r.city]), [['110001', 'New Delhi'], ['411057', 'Pune'], ['560038', 'Bengaluru']]);
    assert.equal(rows[1]!.postOffices, 'Hinjewadi, Wakad', 'sub office first, suffixes removed');
    assert.throws(() => pincodeRowsFromCsv('name,pin\nA,411001'), /Missing columns/);
  });

  test('admins add pincodes to an area (official list only); one pincode can serve two areas', async () => {
    const admin = await createUser(ctx, 'admin', ['areas.manage']);
    const area = await post(ctx, '/api/admin/localities', { name: 'T-Wakad', city: 'Pune' }, admin.auth);
    assert.equal(area.status, 201, JSON.stringify(area.body));
    const added = await post(ctx, `/api/admin/localities/${area.body.id}/pincodes`, { pincode: '411057' }, admin.auth);
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.deepEqual(added.body.pincodes.map((p: { pincode: string }) => p.pincode), ['411057']);
    assert.equal((await post(ctx, `/api/admin/localities/${area.body.id}/pincodes`, { pincode: '999999' }, admin.auth)).body.error, 'unknown_pincode');
    const second = await post(ctx, '/api/admin/localities', { name: 'T-Hinjewadi', city: 'Pune' }, admin.auth);
    await post(ctx, `/api/admin/localities/${second.body.id}/pincodes`, { pincode: '411057' }, admin.auth);
    const lookup = await get(ctx, '/api/localities/pincode/411057');
    assert.deepEqual(lookup.body.areas.map((a: { name: string }) => a.name).sort(), ['T-Hinjewadi', 'T-Wakad']);
    const removed = await send(ctx, 'DELETE', `/api/admin/localities/${second.body.id}/pincodes/411057`, undefined, admin.auth);
    assert.deepEqual(removed.body.pincodes, []);
    const bg = await createUser(ctx, 'admin', ['properties.verify']);
    assert.equal((await post(ctx, `/api/admin/localities/${area.body.id}/pincodes`, { pincode: '411045' }, bg.auth)).status, 403);
  });

  test('owners type any city and area (pincode not checked against our areas); the pincode is needed before Send for review', async () => {
    const user = await createUser(ctx, 'renter');
    const onboard = await post(ctx, '/api/owner/onboard', { name: 'Pin Owner' }, user.auth);
    const auth = { authorization: `Bearer ${onboard.body.accessToken}` };
    const base = { name: 'Pin Hall', description: 'A hall', activities: ['dance'], areaSqft: 600, capacity: 20, accessNote: 'Key at the gate.', locality: 'Baner', address: '1 Road, Baner, Pune' };
    const other = await post(ctx, '/api/owner/spaces', { ...base, name: 'Pin Nashik', city: 'nashik', locality: 'college road', pincode: '422005' }, auth);
    assert.equal(other.status, 201, JSON.stringify(other.body));
    const saved = await get(ctx, `/api/owner/spaces/${other.body.id}`, auth);
    assert.equal(saved.body.city, 'Nashik');
    assert.equal(saved.body.locality, 'College Road');
    assert.equal((await post(ctx, '/api/owner/spaces', { ...base, locality: 'Baner<script>' }, auth)).status, 400);
    assert.equal((await post(ctx, '/api/owner/spaces', { ...base, pincode: '4110' }, auth)).status, 400);
    const created = await post(ctx, '/api/owner/spaces', base, auth);
    assert.equal(created.status, 201, 'pincode can be added later');
    const id = created.body.id;
    await send(ctx, 'PUT', `/api/owner/spaces/${id}/hours`, { hours: Array.from({ length: 7 }, (_, weekday) => ({ weekday, open: '08:00', close: '21:00' })) }, auth);
    await uploadSpacePhotos(ctx, `/api/owner/spaces/${id}/photos`, auth, [await testJpeg()]);
    await setOwnerRates(ctx, id, auth);
    const blocked = await sendForReview(ctx, id, { acceptTerms: true }, auth);
    assert.equal(blocked.body.error, 'listing_incomplete');
    assert.match(blocked.body.message, /pincode/);
    assert.equal((await send(ctx, 'PATCH', `/api/owner/spaces/${id}`, { pincode: '411045' }, auth)).status, 200);
    assert.equal((await get(ctx, `/api/owner/spaces/${id}`, auth)).body.pincode, '411045');
    assert.equal((await sendForReview(ctx, id, { acceptTerms: true }, auth)).status, 200);
  });

  test('customers search by pincode: that pincode, plus spaces in the areas it covers', async () => {
    const owner = await createUser(ctx, 'owner');
    const a = await createSpace(ctx, owner.id, { name: 'Pin Baner A', locality: 'Baner' });
    await createSpace(ctx, owner.id, { name: 'Pin Kothrud', locality: 'Kothrud' });
    const b = await createSpace(ctx, owner.id, { name: 'Pin Baner B (no pincode)', locality: 'Baner', pincode: null });
    const res = await get(ctx, '/api/spaces?pincode=411045&pageSize=50');
    assert.equal(res.status, 200);
    const ids = res.body.items.map((s: { id: number }) => s.id);
    assert.ok(ids.includes(a.id) && ids.includes(b.id), 'Baner spaces, with or without a pincode');
    assert.ok(!res.body.items.some((s: { name: string }) => s.name === 'Pin Kothrud'));
    assert.equal((await get(ctx, '/api/spaces?pincode=12')).status, 400);
  });
});
