// SMS: login codes through MSG91 (DLT-registered sender and template, required in India).
// - MSG91 keys set: the code is sent with MSG91's Flow API (built-in fetch, no extra library).
// - Tests: kept in memory (testOutbox), so tests can read the code.
// - Development without keys: printed to the log (the sign-in screen also shows it).
// - Production without keys: the API does not start (config/env.ts), so a missing provider is noticed at once.
// Never log the code or the full phone number when sending for real.
import { env } from '../config/env';
import { HttpError } from '../middleware/error';

export interface SmsMessage {
  to: string;
  body: string;
}

/** Messages "sent" while NODE_ENV=test, so tests can read OTP codes. */
export const testOutbox: SmsMessage[] = [];

const msg91Ready = () => Boolean(env.MSG91_AUTH_KEY && env.MSG91_OTP_TEMPLATE_ID);
const last4 = (phone: string) => `…${phone.slice(-4)}`;

/** MSG91 Flow API: one recipient, the template's variable filled in. Throws on any failure. */
async function msg91Flow(templateId: string, phone: string, vars: Record<string, string>): Promise<void> {
  const res = await fetch(`${env.MSG91_BASE_URL}/api/v5/flow/`, {
    method: 'POST',
    headers: { authkey: env.MSG91_AUTH_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    // MSG91 wants the number with country code and no "+", e.g. 919876543210.
    body: JSON.stringify({ template_id: templateId, short_url: '0', recipients: [{ mobiles: phone.replace(/^\+/, ''), ...vars }] }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => null)) as { type?: string; message?: string } | null;
  if (!res.ok || data?.type !== 'success') {
    throw new Error(`MSG91 ${res.status}: ${String(data?.message ?? 'no details').slice(0, 120)}`);
  }
}

/**
 * Sends a sign-in code. Throws HttpError 503 (sms_failed) if the SMS could not be sent; the caller removes the
 * unsent code. The text itself lives in the MSG91/DLT template; the text below is only for tests and development.
 */
export async function sendOtpSms(phone: string, code: string, minutes: number): Promise<void> {
  const text = `${code} is your Elite Spaces sign-in code. It expires in ${minutes} minutes. Do not share it with anyone. - Elite Spaces`;
  if (env.NODE_ENV === 'test' && !msg91Ready()) {
    testOutbox.push({ to: phone, body: text });
    return;
  }
  if (!msg91Ready()) {
    if (env.NODE_ENV === 'development') {
      // Development only: printed so you can sign in locally. Never in production (it cannot start without MSG91).
      console.log(`[sms:dev] to ${phone}: ${text}`);
      return;
    }
    throw new HttpError(503, 'We could not send the code right now. Please try again in a minute.', 'sms_failed');
  }
  try {
    await msg91Flow(env.MSG91_OTP_TEMPLATE_ID!, phone, { [env.MSG91_OTP_VAR]: code });
  } catch (err) {
    console.error(`[sms] sign-in code to ${last4(phone)} not sent:`, (err as Error).message);
    throw new HttpError(503, 'We could not send the code right now. Please try again in a minute.', 'sms_failed');
  }
}
