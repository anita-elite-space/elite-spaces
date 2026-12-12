import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { AdminSupportConversation, SupportMessage } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { SupportChat } from '@/components/SupportChat';
import { SupportInboxList, supportFilter } from '@/components/admin/SupportInboxList';
import { api, ApiError } from '@/lib/api';
import { has, requirePagePermission } from '@/lib/admin';
import { adminSupportAction, adminSupportReplyAction } from '@/lib/admin-actions';
import { istDate, SUPPORT_TOPIC_LABELS } from '@/lib/format';
import { BackButton } from '@/components/BackButton';

export const metadata = { title: 'Support chat' };

const ROLE: Record<string, string> = { renter: 'Customer', owner: 'Space owner', admin: 'Admin' };
const initials = (name: string | null) =>
  (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export default async function AdminSupportChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; filter?: string }> }) {
  const { id } = await params;
  const permissions = await requirePagePermission(`/admin/support/${id}`, 'support.manage');
  if (!/^\d{1,15}$/.test(id)) notFound();
  const sp = await searchParams;
  const filter = supportFilter(sp.filter);
  let data: { conversation: AdminSupportConversation; messages: SupportMessage[] };
  try {
    data = await api(`/api/admin/support/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const { items } = await api<{ items: AdminSupportConversation[] }>(`/api/admin/support?filter=${filter}`);
  const c = data.conversation;
  const who = c.user.name ?? `Phone ending ${c.user.phoneLast4}`;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <BackButton href={`/admin/support?filter=${filter}`} label="Back to support chats" />
          <h1 className="admin-title">#{c.id} · {SUPPORT_TOPIC_LABELS[c.topic]}</h1>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="inbox has-chat">
        <SupportInboxList items={items} filter={filter} activeId={c.id} />
        <div className="inbox-side">
          <SupportChat
            feedUrl={`/admin/support/${c.id}/feed`}
            initial={data.messages}
            initialStatus={c.status}
            mode="admin"
            send={adminSupportReplyAction.bind(null, c.id)}
            title={who}
            avatar={initials(c.user.name)}
            actions={
              <form action={adminSupportAction} className="row" style={{ gap: 6 }}>
                <input type="hidden" name="id" value={c.id} />
                {c.assignedTo === null && <button className="btn btn-ghost btn-small" type="submit" name="action" value="assign">Assign to me</button>}
                {c.status === 'open' && <button className="btn btn-ghost btn-small" type="submit" name="action" value="close">Close chat</button>}
                {c.status === 'closed' && <button className="btn btn-small" type="submit" name="action" value="reopen">Reopen chat</button>}
              </form>
            }
          />
          <aside className="card stack" style={{ gap: 10 }}>
            <strong>About this person</strong>
            <div className="row" style={{ gap: 10 }}>
              <span className="avatar" aria-hidden>{initials(c.user.name)}</span>
              <div>
                <div style={{ fontWeight: 700 }}>{c.user.name ?? 'No name given'}</div>
                <div className="faint">{c.user.talentId ? 'Talent' : ROLE[c.user.role] ?? c.user.role}</div>
              </div>
            </div>
            <div className="faint">Phone ending …{c.user.phoneLast4}</div>
            <div className="faint">Member since {istDate(c.user.joinedAt)}</div>
            {c.user.talentId && has(permissions, 'talent.manage') && <Link href={`/admin/talent/${c.user.talentId}`} className="strong-link">Open talent profile →</Link>}
            <hr />
            <div className="faint">Assigned to: {c.assignedTo ? c.assignedTo.name ?? 'Admin' : 'nobody yet'}</div>
            <div className="faint">{c.status === 'closed' ? 'Closed' : c.waitingForUs ? 'Waiting for us' : 'Waiting for the customer'}</div>
            <p className="faint" style={{ margin: 0 }}>Never ask for OTPs, PINs, card numbers or full Aadhaar. Safety problems: ask them to use Report a problem.</p>
          </aside>
        </div>
      </div>
    </div>
  );
}
