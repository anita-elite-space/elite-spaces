// FAQ chat insights: counts per question only; unknown questions refused; admins (customer care) read them.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FAQ_ITEMS, FAQ_TOPICS, faqFor } from '@elite/shared';
import { createUser, get, post, startTestApp, type TestContext } from './helpers';

let ctx: TestContext;
before(async () => {
  ctx = await startTestApp();
  await ctx.db.query('DELETE FROM faq_stats');
});
after(async () => {
  await ctx.close();
});

describe('FAQ chat', () => {
  test('content: unique ids, every question in a known topic; owners also get owner topics', () => {
    assert.equal(new Set(FAQ_ITEMS.map((i) => i.id)).size, FAQ_ITEMS.length);
    const topicIds = new Set(FAQ_TOPICS.map((t) => t.id));
    assert.ok(FAQ_ITEMS.every((i) => topicIds.has(i.topic)));
    assert.ok(faqFor(true).items.length > faqFor(false).items.length);
    assert.ok(!faqFor(false).topics.some((t) => t.audience === 'owner'));
    assert.ok(!faqFor(false, false).topics.some((t) => t.bookingsOnly), 'booking topics wait for phase 2');
    assert.ok(faqFor(true, false).topics.some((t) => t.id === 'owner-listing'), 'owners still get their topics');
  });

  test('views and "did this help" are counted (no sign-in needed); admins with customer care read them', async () => {
    const id = FAQ_ITEMS[0].id;
    for (const event of ['view', 'view', 'helpful', 'not_helpful']) {
      assert.equal((await post(ctx, '/api/faq/events', { questionId: id, event })).status, 204);
    }
    assert.equal((await post(ctx, '/api/faq/events', { questionId: 'made-up', event: 'view' })).status, 400);
    assert.equal((await post(ctx, '/api/faq/events', { questionId: id, event: 'view', name: 'x' })).status, 400, 'nothing else accepted');

    const care = await createUser(ctx, 'admin', ['support.manage']);
    const stats = await get(ctx, '/api/admin/faq-stats', care.auth);
    assert.equal(stats.status, 200);
    const row = stats.body.items.find((r: { id: string }) => r.id === id);
    assert.deepEqual([row.views, row.helpful, row.notHelpful], [2, 1, 1]);
    assert.equal(stats.body.items.length, FAQ_ITEMS.length, 'every question listed');
    const bg = await createUser(ctx, 'admin', ['properties.verify']);
    assert.equal((await get(ctx, '/api/admin/faq-stats', bg.auth)).status, 403);
  });
});
