import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminSupportConversation, SupportMessage } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SupportChat } from '@/components/SupportChat';
import { api, ApiError } from '@/lib/api';
import { has, requirePagePermission } from '@/lib/admin';
import { adminSupportAction, adminSupportReplyAction } from '@/lib/admin-actions';
import { istDate, SUPPORT_TOPIC_LABELS } from '@/lib/format';

export const metadata = { title: 'Support chat' };

const ROLE: Record<string, string> = { renter: 'Customer', owner: 'Studio owner', admin: 'Admin' };

export default async function AdminSupportChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const permissions = await requirePagePermission(`/admin/support/${id}`, 'support.manage');
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  let data: { conversation: AdminSupportConversation; messages: SupportMessage[] };
  try {
    data = await api(`/api/admin/support/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const c = data.conversation;
  return (
    <div className="stack">
      <Link href="/admin/support" className="faint">← Support chats</Link>
      <div className="row">
        <h1 className="admin-title" style={{ margin: 0 }}>#{c.id} · {SUPPORT_TOPIC_LABELS[c.topic]}</h1>
        <div className="spacer" />
        <form action={adminSupportAction} className="row" style={{ gap: 8 }}>
          <input type="hidden" name="id" value={c.id} />
          <button className="btn btn-ghost btn-small" type="submit" name="action" value="assign">Assign to me</button>
          {c.status === 'open' && <button className="btn btn-ghost btn-small" type="submit" name="action" value="close">Close chat</button>}
        </form>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="support-layout">
        <SupportChat feedUrl={`/admin/support/${c.id}/feed`} initial={data.messages} initialStatus={c.status} mode="admin" send={adminSupportReplyAction.bind(null, c.id)} />
        <aside className="card stack" style={{ gap: 8, alignSelf: 'start' }}>
          <strong>Who is this?</strong>
          <div>{c.user.name ?? 'No name given'}</div>
          <div className="faint">{c.user.talentId ? 'Talent' : ROLE[c.user.role] ?? c.user.role} · phone ending …{c.user.phoneLast4}</div>
          <div className="faint">Member since {istDate(c.user.joinedAt)}</div>
          {c.user.talentId && has(permissions, 'talent.manage') && <Link href={`/admin/talent/${c.user.talentId}`}>Open talent profile →</Link>}
          <hr />
          <div className="faint">Assigned to: {c.assignedTo ? c.assignedTo.name ?? 'Admin' : 'nobody yet'}</div>
          <div className="faint">Status: {c.status === 'closed' ? 'Closed' : c.waitingForUs ? 'Waiting for us' : 'Waiting for customer'}</div>
          <p className="faint" style={{ margin: 0 }}>
            Never ask for OTPs, PINs, card numbers or full Aadhaar. For safety problems, ask the person to use Report a problem.
          </p>
        </aside>
      </div>
    </div>
  );
}
