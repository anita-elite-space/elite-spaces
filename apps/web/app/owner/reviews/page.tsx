import type { OwnerReview } from '@elite/shared';
import { Stars } from '@/components/Stars';
import { api } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Reviews' };

export default async function OwnerReviewsPage() {
  await requireOwnerPage('/owner/reviews');
  const { items } = await api<{ items: OwnerReview[] }>('/api/owner/reviews');
  const avg = items.length ? items.reduce((s, r) => s + r.rating, 0) / items.length : null;
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">⭐ Reviews</h1>
          <p className="page-sub">What customers say after their booking. Shown on your studio page with first names only.</p>
        </div>
      </div>
      {avg !== null && (
        <div className="stat-grid">
          <div className="stat type-workshop"><span className="stat-icon" aria-hidden>⭐</span><div className="stat-value">{avg.toFixed(1)}</div><div className="stat-label">Average from {items.length} review{items.length === 1 ? '' : 's'}</div></div>
        </div>
      )}
      {items.length === 0 ? (
        <div className="empty-state"><span aria-hidden>⭐</span><p>No reviews yet. Customers can review after their booking has taken place.</p></div>
      ) : (
        <div className="review-list">
          {items.map((r) => (
            <article key={r.id} className="review-item">
              <header>
                <strong>{r.firstName ?? 'Former customer'}</strong>
                <Stars rating={r.rating} />
                <span className="faint">{r.spaceName} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}</span>
              </header>
              {r.comment && <p>{r.comment}</p>}
            </article>
          ))}
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>Think a review breaks the rules? Tell us in Help &amp; support.</p>
    </div>
  );
}
