import Link from 'next/link';
import type { AdminSupportConversation } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { istDayTime, SUPPORT_TOPIC_LABELS } from '@/lib/format';

export const metadata = { title: 'Support chats' };

const FILTERS = [
  { key: 'waiting', label: 'Waiting for us' },
  { key: 'new', label: 'New (no reply yet)' },
  { key: 'mine', label: 'Assigned to me' },
  { key: 'waiting_customer', label: 'Waiting for customer' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
] as const;

const ROLE: Record<string, string> = { renter: 'Customer', owner: 'Studio owner', admin: 'Admin' };

export default async function SupportInboxPage({ searchParams }: { searchParams: Promise<{ filter?: string; ok?: string; error?: string }> }) {
  await requirePagePermission('/admin/support', 'support.manage');
  const sp = await searchParams;
  const filter = FILTERS.some((f) => f.key === sp.filter) ? sp.filter! : 'waiting';
  const { items } = await api<{ items: AdminSupportConversation[] }>(`/api/admin/support?filter=${filter}`);
  return (
    <div className="stack">
      <h1 className="admin-title">💬 Support chats</h1>
      <p className="muted" style={{ margin: 0 }}>
        Help &amp; support chats from customers, talent and studio owners. Oldest waiting chat first. Customers see your replies as
        “Elite Spaces support”. Safety problems belong in Safety: ask the person to use Report a problem.
      </p>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="chips">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/admin/support?filter=${f.key}`} className={`chip ${filter === f.key ? 'chip-on' : ''}`}>{f.label}</Link>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="card muted">Nothing here. 🎉</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Chat</th><th>From</th><th>Last message</th><th>Assigned</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/admin/support/${c.id}`} className="strong-link">#{c.id} · {SUPPORT_TOPIC_LABELS[c.topic]}</Link>
                    {c.unread > 0 && <> <span className="badge badge-bad">{c.unread} new</span></>}
                  </td>
                  <td>
                    {c.user.name ?? 'No name'} <span className="faint">· …{c.user.phoneLast4}</span>
                    <div className="faint">{c.user.talentId ? 'Talent' : ROLE[c.user.role] ?? c.user.role}</div>
                  </td>
                  <td style={{ maxWidth: 320 }}>
                    <div className="chat-snippet">{c.lastMessage ?? ''}</div>
                    <div className="faint">{istDayTime(c.lastMessageAt)}</div>
                  </td>
                  <td>{c.assignedTo?.name ?? (c.assignedTo ? 'Admin' : <span className="faint">—</span>)}</td>
                  <td>
                    <span className={`badge ${c.status === 'closed' ? '' : c.waitingForUs ? 'badge-warn' : 'badge-ok'}`}>
                      {c.status === 'closed' ? 'Closed' : c.isNew ? 'New' : c.waitingForUs ? 'Waiting for us' : 'Waiting for customer'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
