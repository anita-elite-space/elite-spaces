import Link from 'next/link';
import type { AdminReview } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { Stars } from '@/components/Stars';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { reviewVisibilityAction } from '@/lib/admin-actions';

export const metadata = { title: 'Reviews' };

export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<{ hidden?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/reviews', 'studios.review', 'studios.manage');
  const sp = await searchParams;
  const hidden = sp.hidden === 'yes' ? 'yes' : sp.hidden === 'no' ? 'no' : undefined;
  const { items } = await api<{ items: AdminReview[] }>(`/api/admin/reviews${hidden ? `?hidden=${hidden}` : ''}`);
  const back = `/admin/reviews${hidden ? `?hidden=${hidden}` : ''}`;
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">⭐ Reviews</h1>
          <p className="page-sub">Customer reviews of studios. Hide one that breaks the rules (abuse, contact details, fake); it leaves the studio page and the star average.</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="tabs" style={{ alignSelf: 'flex-start' }}>
        <Link href="/admin/reviews" className={`tab ${!hidden ? 'on' : ''}`}>All</Link>
        <Link href="/admin/reviews?hidden=no" className={`tab ${hidden === 'no' ? 'on' : ''}`}>Visible</Link>
        <Link href="/admin/reviews?hidden=yes" className={`tab ${hidden === 'yes' ? 'on' : ''}`}>Hidden</Link>
      </nav>
      {items.length === 0 ? (
        <div className="card muted">No reviews.</div>
      ) : (
        <div className="review-list">
          {items.map((r) => (
            <article key={r.id} className={`review-item ${r.hidden ? 'is-hidden' : ''}`}>
              <header>
                <strong>{r.customer.name ?? 'Former customer'}</strong>
                <Stars rating={r.rating} />
                <span className="faint">{r.spaceName} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}</span>
                {r.hidden && <span className="badge badge-muted">Hidden: {r.hiddenReason}</span>}
              </header>
              {r.comment && <p>{r.comment}</p>}
              <form action={reviewVisibilityAction} className="inline-form" style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="back" value={back} />
                {r.hidden ? (
                  <button className="btn btn-ghost btn-small" type="submit" name="action" value="unhide">Show again</button>
                ) : (
                  <>
                    <input name="reason" required minLength={3} maxLength={255} placeholder="Reason for hiding" aria-label="Reason for hiding" />
                    <button className="btn btn-danger btn-small" type="submit" name="action" value="hide">Hide</button>
                  </>
                )}
              </form>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
