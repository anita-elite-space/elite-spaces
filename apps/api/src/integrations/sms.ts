// OTP and booking SMS or WhatsApp provider (needs DLT registration in India).
// Until a provider is connected: development logs the message, test keeps it in memory,
// production refuses to send so a missing provider is noticed immediately.
import { env } from '../config/env';

export interface SmsMessage {
  to: string;
  body: string;
}

/** Messages "sent" while NODE_ENV=test, so tests can read OTP codes. */
export const testOutbox: SmsMessage[] = [];

export async function sendSms(to: string, body: string): Promise<void> {
  if (env.NODE_ENV === 'test') {
    testOutbox.push({ to, body });
    return;
  }
  if (env.NODE_ENV === 'development') {
    // Development only: the OTP is printed so you can sign in locally. Never do this in production.
    console.log(`[sms:dev] to ${to}: ${body}`);
    return;
  }
  throw new Error('SMS provider is not configured');
}
