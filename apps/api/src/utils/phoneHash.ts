// Keyed one-way fingerprint of a phone number (HMAC-SHA256). Used to remember blocked talent after their
// account is deleted without keeping the number. A plain hash would be reversible (only ~10^10 Indian mobile
// numbers), so a server secret is mixed in. Changing the key makes old fingerprints stop matching.
import crypto from 'node:crypto';
import { env } from '../config/env';

const key = env.PHONE_HASH_SECRET ?? crypto.createHash('sha256').update(`phone-fingerprint:${env.JWT_REFRESH_SECRET}`).digest('hex');

export const phoneFingerprint = (phone: string) => crypto.createHmac('sha256', key).update(phone).digest('hex');
