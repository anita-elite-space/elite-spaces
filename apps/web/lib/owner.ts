// Owner dashboard pages run alongside the owner layout, so each page checks the account itself
// before calling the owner API (the layout shows sign-in or "List your studio" instead).
import { redirect } from 'next/navigation';
import { getMe } from './api';

export async function requireOwnerPage(path: string) {
  const me = await getMe();
  if (!me) redirect(`/signin?next=${encodeURIComponent(path)}`);
  if (me.role !== 'owner') redirect('/owner');
  return me;
}

/** For /owner itself: null when the layout is showing sign-in or "List your studio". */
export async function ownerOrNull() {
  const me = await getMe();
  return me && me.role === 'owner' ? me : null;
}
