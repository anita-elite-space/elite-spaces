// Golden rule (docs/product/elite-talent-business-rules.md, section 3): no direct contact between customers and talent.
// Finds phone numbers, emails, links, social handles and "contact me outside" wording in free text.
// Used for talent profile text now and for chat messages in Phase 4 (where the plain word "number" is also flagged).

export interface ContactCheckOptions {
  /** Flag the plain word "number" too. Chat: yes. Profiles: no ("number of dancers" is fine). */
  flagNumberWord?: boolean;
}

const PATTERNS: { label: string; re: RegExp }[] = [
  // 10+ digits (an Indian mobile), allowing spaces, dots, dashes, brackets and + between them.
  // Year ranges like "2018-2024" (8 digits) are not flagged.
  { label: 'a phone number', re: /(?:\+?\d[\s().-]*){10,}/ },
  { label: 'an email address', re: /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9.-]+\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,}/i },
  { label: 'a link', re: /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|in|net|org|io|co|me|ly|app|link|bio|page|site|online|store)\b/i },
  { label: 'a social media handle', re: /(?:^|[\s(])@[a-z0-9_.]{2,}/i },
  {
    label: 'a messaging app or social media name',
    re: /\b(?:whats\s*app|watsapp|whatsap|wa\.me|insta(?:gram)?|telegram|snap\s*chat|facebook|fb\s*id|twitter|youtube\s*channel|linkedin|signal\s*app)\b/i,
  },
  {
    label: 'a request to contact outside Elite Spaces',
    re: /\b(?:call\s+me|text\s+me|dm\s+me|ping\s+me|message\s+me|contact\s+me|reach\s+me|my\s+(?:mobile|phone|cell|contact|whatsapp)|phone\s+no|mobile\s+no)\b/i,
  },
];

const NUMBER_WORD = { label: 'the word "number"', re: /\bnumber\b/i };

/** Returns what was found (e.g. "a phone number"), or null when the text is clean. */
export function findContactInfo(text: string | null | undefined, opts: ContactCheckOptions = {}): string | null {
  if (!text) return null;
  const patterns = opts.flagNumberWord ? [...PATTERNS, NUMBER_WORD] : PATTERNS;
  return patterns.find((p) => p.re.test(text))?.label ?? null;
}
