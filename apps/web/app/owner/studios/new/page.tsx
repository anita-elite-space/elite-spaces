import Link from 'next/link';
import type { Locality } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { api } from '@/lib/api';
import { createOwnerStudioAction } from '@/lib/owner-actions';
import { requireOwnerPage } from '@/lib/owner';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Add a space' };

export default async function OwnerNewStudioPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/studios/new');
  const sp = await searchParams;
  const { items: areas } = await api<{ items: Locality[] }>('/api/localities', { auth: false });
  return (
    <div className="stack">
      <BackButton href="/owner/studios" label="Back to my spaces" />
      <div className="page-head">
        <div>
          <h1 className="admin-title">Add a space</h1>
          <p className="page-sub">Step 1 of 3: the main details. Next you add opening hours and photos, then send it to us for review. Elite Spaces sets the price customers pay and your payout.</p>
        </div>
      </div>
      <ol className="progress-steps" style={{ maxWidth: 520 }}>
        <li className="now"><span className="dot">1</span>Details</li>
        <li><span className="dot">2</span>Hours and photos</li>
        <li><span className="dot">3</span>Review</li>
        <li><span className="dot">✓</span>Live</li>
      </ol>
      <Flash ok={sp.ok} error={sp.error} />
      <form action={createOwnerStudioAction} className="card stack">
        <StudioDetailsFields areas={areas} showPrice={false} />
        <div className="row">
          <button className="btn btn-gradient" type="submit">Save and continue</button>
          <span className="faint">Saved as a draft; nothing is public yet. Your area is missing? Ask us in Help &amp; support.</span>
        </div>
      </form>
    </div>
  );
}
