// "Close a space": the owner's spaces that have been sent for review or are live, closing or closed. Drafts are not
// here (they are deleted on their own page). The forms are on /owner/close/[id].
import Link from 'next/link';
import type { OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { api } from '@/lib/api';
import { istDate } from '@/lib/format';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Close a space' };

function action(s: OwnerSpace): string | null {
  if (s.status === 'closing') return 'View request';
  if (s.status === 'closed') return null;
  return 'Close';
}

export default async function OwnerClosePage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/close');
  const sp = await searchParams;
  const { items: all } = await api<{ items: OwnerSpace[] }>('/api/owner/spaces');
  const items = all.filter((s) => s.status !== 'draft');
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">Close a space</h1>
          <p className="page-sub">
            Sold a space or no longer renting it out? Close it: it leaves search at once, bookings already made still go ahead,
            and our team confirms. Past bookings, payouts and reviews stay in your dashboard.
          </p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      {items.length === 0 ? (
        <div className="empty-state"><p>No spaces to close. Drafts that were never live can be deleted on their own page in My spaces.</p></div>
      ) : (
        <div className="stack-sm">
          {items.map((s) => {
            const label = action(s);
            const body = (
              <>
                <div className="chat-item-main">
                  <div className="chat-item-top">
                    <strong>{s.name}</strong>
                    <SpaceStatusBadge status={s.status} />
                  </div>
                  <span className="faint">
                    {s.locality}
                    {s.status === 'closed' && s.closeRequest?.approvedAt ? ` · closed ${istDate(s.closeRequest.approvedAt)}` : ''}
                    {s.status === 'closing' ? ' · closure requested' : ''}
                  </span>
                </div>
                {label && <span aria-hidden className="view-link">{label} →</span>}
              </>
            );
            return label ? (
              <Link key={s.id} href={`/owner/close/${s.id}`} className="list-item">{body}</Link>
            ) : (
              <div key={s.id} className="list-item">{body}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}
