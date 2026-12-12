import Link from 'next/link';
import { Flash } from '@/components/admin/Flash';
import { TalentFields } from '@/components/admin/TalentFields';
import { createTalentAction } from '@/lib/admin-actions';
import { requirePagePermission, type Flash as FlashMessage } from '@/lib/admin';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Add talent' };

export default async function NewTalentPage({ searchParams }: { searchParams: Promise<FlashMessage> }) {
  await requirePagePermission('/admin/talent/new', 'talent.manage');
  const flash = await searchParams;
  return (
    <div className="stack">
      <BackButton href="/admin/talent" label="Back to all talent" />
      <h1 className="admin-title">Add talent</h1>
      <Flash {...flash} />
      <form action={createTalentAction} className="card stack">
        <TalentFields />
        <div className="row">
          <button className="btn" type="submit">Create profile</button>
          <span className="faint">It is saved as a draft. You add videos on the next page.</span>
        </div>
      </form>
    </div>
  );
}
