// Close one space for good, or follow / cancel its closure request. Drafts go to their own page (delete is there).
import { notFound, redirect } from 'next/navigation';
import type { OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SpaceStatusBadge } from '@/components/admin/SpaceStatusBadge';
import { BackButton } from '@/components/BackButton';
import { SpaceClosingPanel } from '@/components/owner/SpaceClosingPanel';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Close a space' };

export default async function OwnerCloseSpacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/close');
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let space: OwnerSpace;
  try {
    space = await api<OwnerSpace>(`/api/owner/spaces/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  if (space.status === 'draft') redirect(`/owner/studios/${space.id}#delete`);
  return (
    <div className="stack">
      <BackButton href="/owner/close" label="Back to close a space" />
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="admin-title">{space.name}</h1>
            <SpaceStatusBadge status={space.status} />
          </div>
          <p className="page-sub">{space.locality}, {space.city}</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <SpaceClosingPanel space={space} />
    </div>
  );
}
