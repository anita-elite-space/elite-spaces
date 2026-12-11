import Link from 'next/link';
import type { OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { api } from '@/lib/api';
import { SPACE_TYPE_EMOJI, SPACE_TYPE_LABELS } from '@/lib/format';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'My studios' };

const NEXT_STEP: Record<string, string> = {
  draft: 'Draft: finish the checklist and send it for review',
  pending_review: 'Our team is reviewing it (usually within 2 working days)',
  verified: 'Live: customers can find and book it',
  suspended: 'Hidden from search. Contact our team.',
};

export default async function OwnerStudiosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/studios');
  const sp = await searchParams;
  const { items } = await api<{ items: OwnerSpace[] }>('/api/owner/spaces');
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">🏢 My studios</h1>
          <p className="page-sub">Edit details, hours and photos any time. New studios go live after our team checks them.</p>
        </div>
        <div className="page-actions"><Link href="/owner/studios/new" className="btn btn-gradient">+ Add a studio</Link></div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      {items.length === 0 ? (
        <div className="empty-state">
          <span aria-hidden>🏗️</span>
          <p>No studios yet.</p>
          <Link href="/owner/studios/new" className="btn btn-gradient">+ Add my first studio</Link>
        </div>
      ) : (
        <div className="stack-sm">
          {items.map((s) => (
            <Link key={s.id} href={`/owner/studios/${s.id}`} className={`list-item type-${s.spaceType}`}>
              {s.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.photos[0].url} alt="" className="studio-thumb" />
              ) : (
                <span className="studio-thumb studio-thumb-empty" aria-hidden>{SPACE_TYPE_EMOJI[s.spaceType]}</span>
              )}
              <div className="chat-item-main">
                <div className="chat-item-top">
                  <strong>{s.name}</strong>
                  <SpaceStatusBadge status={s.status} />
                </div>
                <span className="faint">
                  {SPACE_TYPE_LABELS[s.spaceType]} · 📍 {s.locality} · {s.instantBook ? '⚡ Instant booking' : '✋ You approve bookings'}
                </span>
                <span className="faint">{NEXT_STEP[s.status]}</span>
              </div>
              <span aria-hidden className="view-link">Edit →</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
