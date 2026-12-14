// The owner's closing statement for a closed space (printable).
import { notFound } from 'next/navigation';
import type { ClosingStatement } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { ClosingStatementView } from '@/components/ClosingStatementView';
import { api, ApiError } from '@/lib/api';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Closing statement' };

export default async function OwnerClosingStatementPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage('/owner/close');
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  let st: ClosingStatement | null = null;
  let notReady = false;
  try {
    st = await api<ClosingStatement>(`/api/owner/spaces/${id}/statement`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    if (err instanceof ApiError && err.status === 409) notReady = true;
    else throw err;
  }
  return (
    <div className="stack">
      <BackButton href={`/owner/close/${id}`} label="Back" />
      {notReady || !st ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Your closing statement is ready once the space is closed.</p></div>
      ) : (
        <ClosingStatementView st={st} />
      )}
    </div>
  );
}
