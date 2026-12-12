import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { NotificationList } from '@/components/NotificationList';
import { getMe } from '@/lib/api';
import { openNotifications } from '@/lib/notifications';

export const metadata: Metadata = { title: 'Notifications', robots: { index: false } };

export default async function NotificationsPage() {
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/notifications');
  const items = await openNotifications();
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-sub">Updates about your bookings, refunds and messages from our team.</p>
        </div>
      </div>
      <NotificationList items={items} emptyText="Nothing new yet. We'll let you know here when something changes." />
    </div>
  );
}
