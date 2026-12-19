import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { OwnerDashboardSummary } from '@elite/shared';
import { AdminNav } from '@/components/admin/AdminNav';
import { api, getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';
import { formatPhone } from '@/lib/format';
import { becomeOwnerAction } from '@/lib/owner-actions';
import { unreadNotifications } from '@/lib/notifications';
import { BackButton } from '@/components/BackButton';
import { LogoMark } from '@/components/LogoMark';
import { DashboardBack } from '@/components/DashboardBack';
import { OwnerTerms } from '@/components/owner/OwnerTerms';
import { OwnerTermsPopup } from '@/components/owner/OwnerTermsPopup';

export const metadata: Metadata = { title: { default: 'Space dashboard', template: '%s · Space dashboard · Elite Spaces' }, robots: { index: false } };

const MENU = [
  { href: '/owner', label: 'Overview' },
  { href: '/owner/bookings', label: 'Bookings' },
  { href: '/owner/calendar', label: 'Calendar' },
  { href: '/owner/studios', label: 'My spaces' },
  { href: '/owner/close', label: 'Close a space' },
  { href: '/owner/reviews', label: 'Reviews' },
  { href: '/owner/earnings', label: 'Earnings' },
  { href: '/owner/notifications', label: 'Notifications' },
  { href: '/owner/activity', label: 'Activity' },
];

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/owner');

  // Not an owner yet: offer "List your space". Studios still need our approval before they go live.
  if (me.role !== 'owner') {
    return (
      <div className="owner-join">
        <div className="owner-join-card">
          <BackButton href="/" label="Back to home" home />
                    <h1 className="page-title">List your space on Elite Spaces</h1>
          {me.role === 'admin' ? (
            <p className="page-sub">Admin accounts cannot own spaces. Add spaces for owners in the admin console instead.</p>
          ) : (
            <>
              <p className="page-sub">
                Reach dancers, musicians, podcasters and creators near you. You manage your space, opening hours and booking
                requests; Elite Spaces sets the price, takes the payments and pays you. Our team checks every space before it goes live.
              </p>
              <ul className="auth-perks owner-perks">
                <li>Live calendar and booking requests</li>
                <li>Approve requests or take instant bookings</li>
                <li>Paid by Elite Spaces every week, by bank transfer</li>
                <li>Customers contact us, not you: we share only first name and booking code</li>
              </ul>
              <OwnerTermsPopup linkText="Read the Cleaning & readiness terms">
                <OwnerTerms />
              </OwnerTermsPopup>
              <form action={becomeOwnerAction} className="stack">
                <div className="field">
                  <label htmlFor="name">Your name</label>
                  <input id="name" name="name" required minLength={2} maxLength={120} defaultValue={me.name ?? ''} placeholder="Your full name" />
                </div>
                <button className="btn btn-gradient btn-big" type="submit">Start listing my space</button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  const [summary, bell] = await Promise.all([api<OwnerDashboardSummary>('/api/owner/summary').catch(() => null), unreadNotifications()]);
  const badges: Record<string, number | undefined> = { '/owner/bookings': summary?.requests.length, '/owner/notifications': bell };
  const items = MENU.map((m) => ({ ...m, badge: badges[m.href] }));
  return (
    <div className="admin-shell owner-shell">
      <aside className="admin-side">
        <Link href="/owner" className="brand">
          <LogoMark />
          Elite <span>Spaces</span>
        </Link>
        <span className="admin-tag">Space dashboard</span>
        <AdminNav items={items} root="/owner" label="Space dashboard menu" />
        <div className="spacer" />
        <div className="admin-me">
          <div className="row" style={{ gap: 10 }}>
            <span className="avatar" aria-hidden>{(me.name ?? 'O').slice(0, 1).toUpperCase()}</span>
            <div style={{ minWidth: 0 }}>
              <div className="admin-me-name">{me.name ?? 'Space owner'}</div>
              <div className="admin-me-phone">{formatPhone(me.phone)}</div>
            </div>
          </div>
          <BackButton href="/" label="Back to website" home />
          <Link href="/me/support" className="btn btn-ghost btn-small btn-block">Help from our team</Link>
          <form action={signOutAction}>
            <button className="btn btn-ghost btn-small btn-block" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="admin-main">
        <DashboardBack root="/owner" />
        {children}
      </main>
    </div>
  );
}
