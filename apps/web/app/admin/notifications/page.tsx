import { NotificationList } from '@/components/NotificationList';
import { requirePagePermission } from '@/lib/admin';
import { openNotifications } from '@/lib/notifications';

export const metadata = { title: 'Notifications' };

export default async function AdminNotificationsPage() {
  await requirePagePermission('/admin/notifications');
  const items = await openNotifications();
  return (
    <div className="stack">
      <h1 className="admin-title">Notifications</h1>
      <p className="muted">Spaces sent for review by their owners and other things waiting for you.</p>
      <NotificationList items={items} emptyText="Nothing waiting for you." />
    </div>
  );
}
