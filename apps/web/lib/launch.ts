// Launch phases, read from the API (one place to switch: BOOKINGS_OPEN / TALENT_OPEN in the API's .env).
// If the API cannot be reached, both count as closed (safe side).
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { api } from './api';

export interface Launch {
  bookingsOpen: boolean;
  talentOpen: boolean;
}

export const getLaunch = cache(async (): Promise<Launch> =>
  api<Launch>('/api/config', { auth: false }).catch(() => ({ bookingsOpen: false, talentOpen: false })),
);

/** Talent, Get Matched, gigs: "not found" until talent opens. */
export async function requireTalentOpen() {
  if (!(await getLaunch()).talentOpen) notFound();
}
