// The list on the Notifications pages (website account, studio dashboard and admin console).
import Link from 'next/link';
import type { AppNotification } from '@elite/shared';
import { istDateTime } from '@/lib/format';

export function NotificationList({ items, emptyText }: { items: AppNotification[]; emptyText: string }) {
  if (items.length === 0) {
    return (
      <div className="empty-state">
                <p>{emptyText}</p>
      </div>
    );
  }
  return (
    <ul className="notif-list">
      {items.map((n) => {
        const inner = (
          <>
            <div className="notif-text">
              <strong>{n.title}</strong>
              <span>{n.body}</span>
              <time className="faint" dateTime={n.createdAt}>{istDateTime(n.createdAt)}</time>
            </div>
            {!n.read && <span className="notif-new">New</span>}
            {n.link && <span className="notif-go" aria-hidden>›</span>}
          </>
        );
        return (
          <li key={n.id}>
            {n.link ? (
              <Link href={n.link} className={`list-item notif ${n.read ? '' : 'notif-unread'}`}>{inner}</Link>
            ) : (
              <div className={`list-item notif ${n.read ? '' : 'notif-unread'}`}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
