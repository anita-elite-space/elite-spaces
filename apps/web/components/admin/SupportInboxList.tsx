import Link from 'next/link';
import type { AdminSupportConversation } from '@elite/shared';
import { istDayTime, SUPPORT_TOPIC_LABELS } from '@/lib/format';

export const SUPPORT_FILTERS = [
  { key: 'waiting', label: 'Waiting' },
  { key: 'new', label: 'New' },
  { key: 'mine', label: 'Mine' },
  { key: 'waiting_customer', label: 'Replied' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
] as const;

export const supportFilter = (raw?: string) => (SUPPORT_FILTERS.some((f) => f.key === raw) ? raw! : 'waiting');

const initials = (name: string | null) =>
  (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** Left side of the support inbox: filter tabs and the list of chats. */
export function SupportInboxList({ items, filter, activeId }: { items: AdminSupportConversation[]; filter: string; activeId?: number }) {
  return (
    <aside className="inbox-list" aria-label="Chats">
      <nav className="tabs" aria-label="Filter chats">
        {SUPPORT_FILTERS.map((f) => (
          <Link key={f.key} href={`/admin/support?filter=${f.key}`} className={`tab ${filter === f.key ? 'on' : ''}`}>{f.label}</Link>
        ))}
      </nav>
      <div className="inbox-items">
        {items.length === 0 ? (
          <p className="inbox-empty">Nothing here. 🎉</p>
        ) : (
          items.map((c) => (
            <Link key={c.id} href={`/admin/support/${c.id}?filter=${filter}`} className={`inbox-item ${c.id === activeId ? 'on' : ''}`}>
              <span className="avatar" aria-hidden>{initials(c.user.name)}</span>
              <div className="chat-item-main">
                <div className="chat-item-top">
                  <strong>{c.user.name ?? `…${c.user.phoneLast4}`}</strong>
                  <span className="chat-item-time">{istDayTime(c.lastMessageAt)}</span>
                </div>
                <span className="faint" style={{ fontSize: '0.8rem' }}>
                  #{c.id} · {SUPPORT_TOPIC_LABELS[c.topic]}
                  {c.status === 'closed' ? ' · Closed' : c.isNew ? ' · 🆕 New' : c.waitingForUs ? ' · ⏳ Waiting' : ''}
                </span>
                <p className="chat-snippet">{c.lastMessage ?? ''}</p>
              </div>
              {c.unread > 0 && <span className="unread-dot">{c.unread}</span>}
            </Link>
          ))
        )}
      </div>
    </aside>
  );
}
