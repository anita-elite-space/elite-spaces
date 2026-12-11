// Stops people pasting secrets into the customer care chat: OTPs, card numbers/CVV and full Aadhaar numbers.
// Our team never needs these, and a chat log is the wrong place for them.

export type SensitiveKind = 'otp' | 'card' | 'aadhaar';

/** Luhn check used by payment card numbers. */
function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

// Verhoeff tables (Aadhaar numbers end with a Verhoeff check digit).
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffOk(digits: string): boolean {
  let c = 0;
  const rev = digits.split('').reverse().map(Number);
  for (let i = 0; i < rev.length; i += 1) c = D[c][P[i % 8][rev[i]]];
  return c === 0;
}

const SECRET_WORD = String.raw`(?:otp|one[\s-]?time[\s-]?(?:password|code)|verification\s*code|security\s*code|cvv|cvc|upi\s*pin|atm\s*pin|m?pin)`;
// The code must follow the word directly ("otp 482913", "OTP is: 4829") or come right before it ("4829 is my otp"),
// so "I did not get the OTP for booking 4521" is still allowed.
const OTP_AFTER = new RegExp(String.raw`\b${SECRET_WORD}\b\s*(?:is|was|=|:|-)?\s*:?\s*\d{3,8}\b`, 'i');
const OTP_BEFORE = new RegExp(String.raw`\b\d{3,8}\s*(?:is|was)\s*(?:my|the)?\s*${SECRET_WORD}\b`, 'i');

/** Returns what kind of secret the text contains, or null if it looks safe. */
export function findSensitiveInfo(text: string): SensitiveKind | null {
  // Digit runs, allowing spaces or dashes between groups ("4111 1111 1111 1111", "2345-6789-0123").
  for (const m of text.matchAll(/\d(?:[\s-]?\d){7,22}/g)) {
    const digits = m[0].replace(/[\s-]/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnOk(digits)) return 'card';
    // A 12-digit Indian mobile with country code (91 + 6-9...) is not an Aadhaar number.
    const looksLikePhone = /^91[6-9]/.test(digits);
    if (digits.length === 12 && /^[2-9]/.test(digits) && !looksLikePhone && verhoeffOk(digits)) return 'aadhaar';
  }
  // A short code next to words like OTP, CVV or PIN ("my otp is 482913", "4829 is the otp").
  if (OTP_AFTER.test(text) || OTP_BEFORE.test(text)) return 'otp';
  return null;
}

export const SENSITIVE_MESSAGE = 'Never share OTPs, PINs, card numbers or your full Aadhaar number, not even with us. Please remove it and send again.';
