import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SHOWCASE_ENABLED, TALENT_CATEGORIES, type ShowcaseItem } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { TALENT_CATEGORY_LABELS, TALENT_CATEGORY_TONE } from '@/lib/format';
import { ShowcaseFeed } from '@/components/ShowcaseFeed';
import { requireTalentOpen } from '@/lib/launch';

export const metadata: Metadata = {
  title: SHOWCASE_ENABLED ? 'Showcase' : 'Page not found',
  description: 'Short performances by verified choreographers, dancers, singers, musicians, DJs and anchors in Pune.',
};

export default async function ShowcasePage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  await requireTalentOpen();
  if (!SHOWCASE_ENABLED) notFound();
  const { category: raw } = await searchParams;
  const category = raw && (TALENT_CATEGORIES as readonly string[]).includes(raw) ? raw : undefined;
  const [me, feed] = await Promise.all([
    getMe(),
    api<{ items: ShowcaseItem[]; hasMore: boolean }>(`/api/showcase${category ? `?category=${category}` : ''}`).catch(() => ({ items: [], hasMore: false })),
  ]);
  const here = `/showcase${category ? `?category=${category}` : ''}`;

  return (
    <div className="showcase-page">
      <div className="container showcase-head">
        <div className="stack" style={{ gap: 6 }}>
          <span className="kicker">▶ Showcase</span>
          <h1 style={{ margin: 0 }}>Watch. Love. <span className="grad-text-dark">Book.</span></h1>
          <p className="muted" style={{ margin: 0 }}>Short performances by verified talent. Tap a video for sound.</p>
        </div>
        <div className="chips">
          <Link href="/showcase" className={`chip ${!category ? 'chip-on' : ''}`}>All</Link>
          {TALENT_CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Link key={c} href={`/showcase?category=${c}`} className={`chip ${TALENT_CATEGORY_TONE[c]} ${category === c ? 'chip-on' : ''}`}>
              {TALENT_CATEGORY_LABELS[c]}
            </Link>
          ))}
        </div>
        {me && <Link href="/me/saved" className="faint">My saved videos →</Link>}
      </div>
      <ShowcaseFeed key={category ?? 'all'} initial={feed.items} hasMore={feed.hasMore} signedIn={Boolean(me)} category={category} returnTo={here} />
    </div>
  );
}
