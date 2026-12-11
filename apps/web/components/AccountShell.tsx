// "My account" area: one side menu for every personal page (bookings, talent, help, settings).
import { SHOWCASE_ENABLED } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { AccountNav, type AccountNavGroup } from './AccountNav';

export async function AccountShell({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  // Signed out: the page itself sends people to sign in.
  if (!me) return <>{children}</>;
  const unread = (await api<{ unread: number }>('/api/support/unread').catch(() => null))?.unread ?? 0;
  const groups: AccountNavGroup[] = [
    {
      label: 'Bookings',
      items: [
        { href: '/bookings', label: 'My bookings', icon: '📅' },
        { href: '/me/matches', label: 'Match requests', icon: '🎯' },
        ...(SHOWCASE_ENABLED ? [{ href: '/me/saved', label: 'Saved videos', icon: '🔖' }] : []),
      ],
    },
    ...(me.role !== 'admin'
      ? [{ label: 'Talent', items: [{ href: '/me/talent', label: 'My talent profile', icon: '🌟' }, { href: '/me/gigs', label: 'Gigs for me', icon: '📋' }] }]
      : []),
    {
      label: 'Help',
      items: [
        { href: '/me/support', label: 'Support chats', icon: '💬', badge: unread },
        { href: '/me/reports', label: 'My reports', icon: '🚩' },
      ],
    },
    {
      label: 'Account',
      items: [
        { href: '/account', label: 'Profile and settings', icon: '👤' },
        ...(me.role === 'owner' ? [{ href: '/owner', label: 'Studio dashboard', icon: '🏢' }] : []),
        ...(me.role === 'admin' ? [{ href: '/admin', label: 'Admin console', icon: '🛠️' }] : []),
      ],
    },
  ];
  return (
    <div className="container account-shell">
      <AccountNav groups={groups} name={me.name ?? 'My account'} sub={me.phone} />
      <div className="account-main">{children}</div>
    </div>
  );
}
