// "My account" area: one side menu for every personal page (bookings, talent, help, settings).
import { SHOWCASE_ENABLED } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { unreadNotifications } from '@/lib/notifications';
import { formatPhone } from '@/lib/format';
import { AccountNav, type AccountNavGroup } from './AccountNav';

export async function AccountShell({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  // Signed out: the page itself sends people to sign in.
  if (!me) return <>{children}</>;
  const [unread, bell] = await Promise.all([
    api<{ unread: number }>('/api/support/unread').then((r) => r.unread).catch(() => 0),
    unreadNotifications(),
  ]);
  const groups: AccountNavGroup[] = [
    {
      label: 'Bookings',
      items: [
        { href: '/bookings', label: 'My bookings' },
        { href: '/me/matches', label: 'Match requests' },
        ...(SHOWCASE_ENABLED ? [{ href: '/me/saved', label: 'Saved videos' }] : []),
      ],
    },
    ...(me.role !== 'admin'
      ? [{ label: 'Talent', items: [{ href: '/me/talent', label: 'My talent profile' }, { href: '/me/gigs', label: 'Gigs for me' }] }]
      : []),
    {
      label: 'Help',
      items: [
        { href: '/me/notifications', label: 'Notifications', badge: bell },
        { href: '/me/support', label: 'Support chats', badge: unread },
        { href: '/me/reports', label: 'My reports' },
      ],
    },
    {
      label: 'Account',
      items: [
        { href: '/account', label: 'Profile and settings' },
        ...(me.role === 'owner' ? [{ href: '/owner', label: 'Space dashboard' }] : []),
        ...(me.role === 'renter' ? [{ href: '/owner', label: 'List your space' }] : []),
        ...(me.role === 'admin' ? [{ href: '/admin', label: 'Admin console' }] : []),
      ],
    },
  ];
  return (
    <div className="container account-shell">
      <AccountNav groups={groups} name={me.name ?? 'My account'} sub={formatPhone(me.phone)} />
      <div className="account-main">{children}</div>
    </div>
  );
}
