'use client';
// Reels-style feed: the video on screen plays (muted until tapped), others pause. Like and save need sign-in.
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import type { ShowcaseItem } from '@elite/shared';
import { loadShowcaseAction, setLikeAction, setSaveAction } from '@/lib/actions';
import { BADGE_ICONS, BADGE_LABELS, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

interface Props {
  initial: ShowcaseItem[];
  hasMore: boolean;
  signedIn: boolean;
  category?: string;
  /** Where "sign in to like" should come back to. */
  returnTo: string;
}

export function ShowcaseFeed({ initial, hasMore: initialHasMore, signedIn, category, returnTo }: Props) {
  const [items, setItems] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [page, setPage] = useState(1);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const videos = useRef(new Map<number, HTMLVideoElement>());

  // Play the video that is mostly on screen; pause the rest.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting && e.intersectionRatio >= 0.6) void v.play().catch(() => {});
          else v.pause();
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    videos.current.forEach((v) => observer.observe(v));
    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    videos.current.forEach((v) => (v.muted = muted));
  }, [muted, items]);

  const setVideo = useCallback((id: number) => (el: HTMLVideoElement | null) => {
    if (el) videos.current.set(id, el);
    else videos.current.delete(id);
  }, []);

  function update(mediaId: number, patch: Partial<ShowcaseItem>) {
    setItems((list) => list.map((i) => (i.mediaId === mediaId ? { ...i, ...patch } : i)));
  }

  async function toggleLike(item: ShowcaseItem) {
    const on = !item.liked;
    update(item.mediaId, { liked: on, likeCount: item.likeCount + (on ? 1 : -1) }); // optimistic
    const res = await setLikeAction(item.mediaId, on);
    if (res.ok) update(item.mediaId, res.data);
    else {
      update(item.mediaId, { liked: item.liked, likeCount: item.likeCount });
      setError(res.message);
    }
  }

  async function toggleSave(item: ShowcaseItem) {
    const on = !item.saved;
    update(item.mediaId, { saved: on });
    const res = await setSaveAction(item.mediaId, on);
    if (!res.ok) {
      update(item.mediaId, { saved: item.saved });
      setError(res.message);
    }
  }

  function loadMore() {
    startLoading(async () => {
      const res = await loadShowcaseAction(page + 1, category);
      if (!res.ok) return setError(res.message);
      setItems((list) => [...list, ...res.data.items.filter((n) => !list.some((o) => o.mediaId === n.mediaId))]);
      setHasMore(res.data.hasMore);
      setPage((p) => p + 1);
    });
  }

  const signInHref = `/signin?next=${encodeURIComponent(returnTo)}`;

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <span aria-hidden>🎬</span>
        <p>No performances here yet. Check back soon!</p>
      </div>
    );
  }

  return (
    <div className="reel-feed">
      {error && <div className="alert alert-bad" role="alert" onClick={() => setError(null)}>{error}</div>}
      {items.map((item) => {
        const t = item.talent;
        const name = t.stageName ?? t.firstName;
        return (
          <article key={item.mediaId} className="reel">
            <video
              ref={setVideo(item.mediaId)}
              src={`/talent/${t.slug}/media/${item.mediaId}`}
              loop
              muted
              playsInline
              preload="metadata"
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              onClick={() => setMuted((m) => !m)}
            />
            <button className="reel-sound" type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Mute'}>
              {muted ? '🔇' : '🔊'}
            </button>
            <div className="reel-shade" aria-hidden />
            <div className="reel-info">
              <Link href={`/talent/${t.slug}`} className="reel-name">{name}</Link>
              <span className="reel-meta">
                {TALENT_CATEGORY_EMOJI[t.category]} {TALENT_CATEGORY_LABELS[t.category]} · 📍 {t.city}{' '}
                <span className={`tier tier-${t.badge}`}>{BADGE_ICONS[t.badge]} {BADGE_LABELS[t.badge]}</span>
              </span>
              <Link href={`/talent/${t.slug}#book`} className="btn btn-gradient btn-small reel-book">💜 Book {name}</Link>
              <Link
                href={`/report?${new URLSearchParams({ type: 'showcase_video', id: String(item.mediaId), label: `${name}'s video` })}`}
                className="reel-report"
                rel="nofollow"
              >
                🚩 Report
              </Link>
            </div>
            <div className="reel-actions">
              {signedIn ? (
                <>
                  <button type="button" className={`reel-btn ${item.liked ? 'on' : ''}`} onClick={() => void toggleLike(item)} aria-pressed={item.liked} aria-label="Like">
                    <span aria-hidden>{item.liked ? '❤️' : '🤍'}</span>
                    <small>{item.likeCount}</small>
                  </button>
                  <button type="button" className={`reel-btn ${item.saved ? 'on' : ''}`} onClick={() => void toggleSave(item)} aria-pressed={item.saved} aria-label="Save">
                    <span aria-hidden>{item.saved ? '🔖' : '📑'}</span>
                    <small>{item.saved ? 'Saved' : 'Save'}</small>
                  </button>
                </>
              ) : (
                <>
                  <Link href={signInHref} className="reel-btn" aria-label="Sign in to like"><span aria-hidden>🤍</span><small>{item.likeCount}</small></Link>
                  <Link href={signInHref} className="reel-btn" aria-label="Sign in to save"><span aria-hidden>📑</span><small>Save</small></Link>
                </>
              )}
            </div>
          </article>
        );
      })}
      {hasMore && (
        <button className="btn btn-ghost reel-more" type="button" onClick={loadMore} disabled={loading}>
          {loading ? 'Loading…' : 'Load more performances'}
        </button>
      )}
    </div>
  );
}
