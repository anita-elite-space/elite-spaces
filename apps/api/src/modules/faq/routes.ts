// FAQ chat insights. The questions and answers live in @elite/shared (faq.ts); here we only count, per question,
// views and "Did this help?" answers. Counts only: no user, no IP, no free text. Anyone may send (signed in or not).
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { FAQ_ITEMS } from '@elite/shared';
import { pool } from '../../config/db';
import { asyncHandler } from '../../middleware/asyncHandler';
import { validateBody } from '../../middleware/validate';
import { faqLimiter } from '../../middleware/rateLimit';

const ids = FAQ_ITEMS.map((i) => i.id) as [string, ...string[]];
export const faqEventSchema = z.object({ questionId: z.enum(ids), event: z.enum(['view', 'helpful', 'not_helpful']) }).strict();

const COLUMN = { view: 'views', helpful: 'helpful', not_helpful: 'not_helpful' } as const;

export const faqRoutes = Router();

// POST /api/faq/events -> count a view or an answer to "Did this help?"
faqRoutes.post(
  '/events',
  faqLimiter,
  validateBody(faqEventSchema),
  asyncHandler(async (req, res) => {
    const { questionId, event } = req.body as z.infer<typeof faqEventSchema>;
    const col = COLUMN[event]; // fixed column name from the map above, never from input
    await pool.execute(`INSERT INTO faq_stats (question_id, ${col}) VALUES (?, 1) ON DUPLICATE KEY UPDATE ${col} = ${col} + 1`, [questionId]);
    res.status(204).end();
  }),
);

/** Admin view: every question with its counts (questions never opened show zeros). */
export async function faqStats() {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT question_id, views, helpful, not_helpful FROM faq_stats');
  const byId = new Map(rows.map((r) => [String(r.question_id), r]));
  return FAQ_ITEMS.map((i) => {
    const r = byId.get(i.id);
    return { id: i.id, topic: i.topic, question: i.question, views: Number(r?.views ?? 0), helpful: Number(r?.helpful ?? 0), notHelpful: Number(r?.not_helpful ?? 0) };
  });
}
