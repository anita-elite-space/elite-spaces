import { NotificationList } from '@/components/NotificationList';
import { requireOwnerPage } from '@/lib/owner';
import { openNotifications } from '@/lib/notifications';

export const metadata = { title: 'Notifications' };

export default async function OwnerNotificationsPage() {
  await requireOwnerPage('/owner/notifications');
  const items = await openNotifications();
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-sub">New booking requests, cancellations, space reviews, payouts and messages from our team.</p>
        </div>
      </div>
      <NotificationList items={items} emptyText="Nothing new yet. New booking requests and messages from our team will show here." />
    </div>
  );
}
