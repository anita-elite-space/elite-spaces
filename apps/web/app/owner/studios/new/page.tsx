import Link from 'next/link';
import { Flash } from '@/components/admin/Flash';
import { StudioDetailsFields } from '@/components/admin/StudioDetailsFields';
import { api } from '@/lib/api';
import { createOwnerStudioAction } from '@/lib/owner-actions';
import { requireOwnerPage } from '@/lib/owner';
import { BackButton } from '@/components/BackButton';
import { SpaceStepBar } from '@/components/owner/SpaceStepBar';

export const metadata = { title: 'Add a space' };

export default async function OwnerNewStudioPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/studios/new');
  const sp = await searchParams;
  return (
    <div className="stack">
      <BackButton href="/owner/studios" label="Back to my spaces" />
      <div className="page-head">
        <div>
          <h1 className="admin-title">Add a space</h1>
          <p className="page-sub">Fill in your space step by step and send it to us for review at the end. Each step is saved as you go. Elite Spaces sets the price customers pay.</p>
        </div>
      </div>
      <SpaceStepBar current={1} />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={createOwnerStudioAction} className="card stack">
        <StudioDetailsFields />
        <div className="row">
          <button className="btn btn-gradient" type="submit">Save &amp; next</button>
          <span className="faint">Saved as a draft; nothing is public yet. Your area is missing? Ask us in Help &amp; support.</span>
        </div>
      </form>
    </div>
  );
}
