import { z } from 'zod';
import { SUPPORT_MESSAGE_MAX, SUPPORT_TOPICS } from '@elite/shared';

const message = z
  .string()
  .trim()
  .min(1, 'Please type a message')
  .max(SUPPORT_MESSAGE_MAX, `Messages can be up to ${SUPPORT_MESSAGE_MAX} characters`);

export const startSchema = z.object({ topic: z.enum(SUPPORT_TOPICS), message }).strict();
export const messageSchema = z.object({ message }).strict();
export const adminStartSchema = z.object({ userId: z.number().int().positive(), topic: z.enum(SUPPORT_TOPICS), message }).strict();

/** ?after=<message id> returns only newer messages (used by the chat window every few seconds). */
export const afterQuerySchema = z.object({
  after: z.preprocess((v) => (v === undefined || v === '' ? undefined : Number(v)), z.number().int().min(0).optional()),
});

export const SUPPORT_FILTERS = ['waiting', 'new', 'waiting_customer', 'mine', 'closed', 'all'] as const;
export const adminSupportQuerySchema = z.object({ filter: z.enum(SUPPORT_FILTERS).default('waiting') });

export type StartBody = z.infer<typeof startSchema>;
export type AdminStartBody = z.infer<typeof adminStartSchema>;
export type SupportFilter = (typeof SUPPORT_FILTERS)[number];
