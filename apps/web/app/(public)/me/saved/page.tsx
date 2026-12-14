import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SHOWCASE_ENABLED, type ShowcaseItem } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { ShowcaseFeed } from '@/components/ShowcaseFeed';
import { BackButton } from '@/components/BackButton';
import { requireTalentOpen } from '@/lib/launch';

export const metadata: Metadata = { title: SHOWCASE_ENABLED ? 'Saved videos' : 'Page not found', robots: { index: false } };

export default async function SavedPage() {
  await requireTalentOpen();
  if (!SHOWCASE_ENABLED) notFound();
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/saved');
  const { items } = await api<{ items: ShowcaseItem[] }>('/api/showcase/saved');
  return (
    <div className="showcase-page">
      <div className="container showcase-head">
        <BackButton href="/showcase" label="Back to Showcase" />
        <h1 style={{ margin: 0 }}>Saved videos</h1>
        {items.length === 0 && <p className="muted" style={{ margin: 0 }}>Tap Save on any performance in the Showcase to keep it here.</p>}
      </div>
      {items.length > 0 && <ShowcaseFeed initial={items} hasMore={false} signedIn returnTo="/me/saved" />}
    </div>
  );
}
