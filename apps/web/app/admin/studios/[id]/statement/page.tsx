// A closed space's closing statement, as the owner sees it (printable).
import { notFound } from 'next/navigation';
import type { AdminSpace, ClosingStatement } from '@elite/shared';
import { BackButton } from '@/components/BackButton';
import { ClosingStatementView } from '@/components/ClosingStatementView';
import { api, ApiError } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';

export const metadata = { title: 'Closing statement' };

export default async function AdminClosingStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  await requirePagePermission(`/admin/studios/${id}/statement`, 'studios.manage', 'studios.review', 'payments.manage');
  let st: ClosingStatement | null = null;
  let ownerName: string | null = null;
  try {
    [st, ownerName] = await Promise.all([
      api<ClosingStatement>(`/api/admin/spaces/${id}/statement`),
      api<AdminSpace>(`/api/admin/spaces/${id}`).then((s) => s.owner.name),
    ]);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 409)) notFound();
    throw err;
  }
  return (
    <div className="stack">
      <BackButton href={`/admin/studios/${id}`} label="Back to the space" />
      <ClosingStatementView st={st} ownerName={ownerName} />
    </div>
  );
}
