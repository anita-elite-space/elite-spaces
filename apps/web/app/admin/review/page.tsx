import Link from 'next/link';
import type { AdminSpace, Paginated } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { studioStatusAction } from '@/lib/admin-actions';
import { api } from '@/lib/api';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { istDateTime, rupees, SPACE_TYPE_LABELS } from '@/lib/format';
import { SendBackForm } from '@/components/admin/SendBackForm';

export const metadata = { title: 'Review queue' };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<FlashMessage> }) {
  await requirePagePermission('/admin/review', 'studios.review');
  const flash = await searchParams;
  const { items } = await api<Paginated<AdminSpace>>('/api/admin/spaces?status=pending_review');

  return (
    <div className="stack">
      <h1 className="admin-title">Review queue</h1>
      <p className="muted" style={{ margin: 0 }}>Spaces that owners have submitted. Approve to make them live, or send them back with a note.</p>
      <Flash {...flash} />

      {items.length === 0 ? (
        <div className="card muted">Nothing waiting for review.</div>
      ) : (
        items.map((s) => (
          <article key={s.id} className="card stack review-card">
            <div className="row">
              {s.photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.photoUrl} alt="" className="review-thumb" />
              )}
              <div className="stack" style={{ gap: 2, flex: 1, minWidth: 200 }}>
                <Link href={`/admin/studios/${s.id}`} className="strong-link">{s.name}</Link>
                <span className="faint">
                  {s.activities.map((a) => SPACE_TYPE_LABELS[a]).join(', ')} · {s.capacity ? `${s.capacity} people · ` : ''}{s.locality} · {rupees(s.pricePerHourPaise)}/hr
                </span>
                <span className="faint">Owner: {s.owner.name ?? 'No name'} · {s.owner.phone} · updated {istDateTime(s.updatedAt)}</span>
              </div>
              <form action={studioStatusAction}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="from" value="review" />
                <input type="hidden" name="action" value="verify" />
                <button className="btn" type="submit">Approve</button>
              </form>
            </div>
            {(() => {
              const sub = [...s.reviewHistory].reverse().find((e) => e.kind === 'submitted');
              const resent = s.reviewHistory.some((e) => e.kind === 'sent_back');
              return (resent || sub?.text) ? (
                <div className="row" style={{ gap: 8 }}>
                  {resent && <span className="badge badge-warn">Re-sent after changes</span>}
                  {sub?.text && <span className="faint">Owner&apos;s note: “{sub.text}”</span>}
                </div>
              ) : null;
            })()}
            <SendBackForm spaceId={s.id} from="review" />
          </article>
        ))
      )}
    </div>
  );
}
