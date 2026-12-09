import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ShowcaseItem } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { ShowcaseFeed } from '@/components/ShowcaseFeed';

export const metadata: Metadata = { title: 'Saved videos', robots: { index: false } };

export default async function SavedPage() {
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/saved');
  const { items } = await api<{ items: ShowcaseItem[] }>('/api/showcase/saved');
  return (
    <div className="showcase-page">
      <div className="container showcase-head">
        <Link href="/showcase" className="faint">← Showcase</Link>
        <h1 style={{ margin: 0 }}>🔖 Saved videos</h1>
        {items.length === 0 && <p className="muted" style={{ margin: 0 }}>Tap 📑 Save on any performance in the Showcase to keep it here.</p>}
      </div>
      {items.length > 0 && <ShowcaseFeed initial={items} hasMore={false} signedIn returnTo="/me/saved" />}
    </div>
  );
}
