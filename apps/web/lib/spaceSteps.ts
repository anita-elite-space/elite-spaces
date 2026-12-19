// The owner's "add / edit a space" form, split into steps. Each step saves on "Save & next"; the last step sends the
// space for review. Used only while a space is a draft (after that the space page is read-only).
import { REQUIRED_PRICE_SLOTS, type OwnerSpace } from '@elite/shared';

export interface SpaceStep {
  n: number;
  key: 'details' | 'hours' | 'rates' | 'photos' | 'equipment' | 'documents' | 'review';
  label: string;
  /** Finished? (optional steps count as finished) */
  done: (s: OwnerSpace) => boolean;
  optional?: boolean;
}

export const SPACE_STEPS: SpaceStep[] = [
  {
    n: 1, key: 'details', label: 'Details',
    done: (s) => Boolean(s.description && s.address && s.areaSqft && s.capacity && s.accessNote?.trim() && s.ownerTermsAccepted),
  },
  { n: 2, key: 'hours', label: 'Opening hours', done: (s) => s.openingHours.length > 0 },
  {
    n: 3, key: 'rates', label: 'Expected rates',
    done: (s) => REQUIRED_PRICE_SLOTS.every((slot) => s.ownerRates.some((r) => r.slot === slot)) && s.pricingTermsAccepted,
  },
  { n: 4, key: 'photos', label: 'Photos', done: (s) => s.photos.length > 0 },
  { n: 5, key: 'equipment', label: 'Equipment & rules', done: () => true, optional: true },
  { n: 6, key: 'documents', label: 'Documents', done: (s) => s.propertyVerification.missing.length === 0 },
  { n: 7, key: 'review', label: 'Review & send', done: () => false },
];

export const LAST_STEP = SPACE_STEPS.length;
export const stepPath = (spaceId: number, n: number) => `/owner/studios/${spaceId}/step/${n}`;

/** The first step that still needs something (or the review step when everything is in). */
export function firstUnfinished(s: OwnerSpace): number {
  return SPACE_STEPS.find((st) => st.n < LAST_STEP && !st.done(s))?.n ?? LAST_STEP;
}

/** Which step a "sent back" reason points to (photos, details, hours…). */
export const SECTION_STEP: Record<string, number> = { details: 1, hours: 2, rates: 3, photos: 4, equipment: 5, rules: 5, verification: 6 };
