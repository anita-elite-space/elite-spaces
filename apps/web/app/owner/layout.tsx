import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { OwnerDashboardSummary } from '@elite/shared';
import { AdminNav } from '@/components/admin/AdminNav';
import { api, getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';
import { becomeOwnerAction } from '@/lib/owner-actions';

export const metadata: Metadata = { title: { default: 'Studio dashboard', template: '%s · Studio dashboard · Elite Spaces' }, robots: { index: false } };

const MENU = [
  { href: '/owner', label: 'Overview', icon: '📊' },
  { href: '/owner/bookings', label: 'Bookings', icon: '📅' },
  { href: '/owner/calendar', label: 'Calendar', icon: '🗓️' },
  { href: '/owner/studios', label: 'My studios', icon: '🏢' },
  { href: '/owner/reviews', label: 'Reviews', icon: '⭐' },
  { href: '/owner/earnings', label: 'Earnings', icon: '💰' },
];

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/owner');

  // Not an owner yet: offer "List your studio". Studios still need our approval before they go live.
  if (me.role !== 'owner') {
    return (
      <div className="owner-join">
        <div className="owner-join-card">
          <Link href="/" className="back">← Back to Elite Spaces</Link>
          <span className="owner-join-icon" aria-hidden>🏢</span>
          <h1 className="page-title">List your studio on Elite Spaces</h1>
          {me.role === 'admin' ? (
            <p className="page-sub">Admin accounts cannot own studios. Add studios for owners in the admin console instead.</p>
          ) : (
            <>
              <p className="page-sub">
                Reach dancers, musicians, podcasters and creators in Pune. You manage your studio, opening hours and booking
                requests; Elite Spaces sets the price, takes the payments and pays you. Our team checks every studio before it goes live.
              </p>
              <ul className="auth-perks owner-perks">
                <li><span aria-hidden>📅</span> Live calendar and booking requests</li>
                <li><span aria-hidden>✅</span> Approve requests or take instant bookings</li>
                <li><span aria-hidden>💸</span> Paid by Elite Spaces every week, by bank transfer</li>
                <li><span aria-hidden>🔒</span> Customers contact us, not you: we share only first name and booking code</li>
              </ul>
              <form action={becomeOwnerAction} className="stack">
                <div className="field">
                  <label htmlFor="name">Your name</label>
                  <input id="name" name="name" required minLength={2} maxLength={120} defaultValue={me.name ?? ''} placeholder="Your full name" />
                </div>
                <button className="btn btn-gradient btn-big" type="submit">Start listing my studio</button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  const summary = await api<OwnerDashboardSummary>('/api/owner/summary').catch(() => null);
  const items = MENU.map((m) => ({ ...m, badge: m.href === '/owner/bookings' ? summary?.requests.length : undefined }));
  return (
    <div className="admin-shell owner-shell">
      <aside className="admin-side">
        <Link href="/owner" className="brand">
          <span className="logo-mark" aria-hidden>E</span>
          Elite <span>Spaces</span>
        </Link>
        <span className="admin-tag">Studio dashboard</span>
        <AdminNav items={items} root="/owner" label="Studio dashboard menu" />
        <div className="spacer" />
        <div className="admin-me">
          <div className="row" style={{ gap: 10 }}>
            <span className="avatar" aria-hidden>{(me.name ?? 'O').slice(0, 1).toUpperCase()}</span>
            <div style={{ minWidth: 0 }}>
              <div className="admin-me-name">{me.name ?? 'Studio owner'}</div>
              <div className="admin-me-phone">{me.phone}</div>
            </div>
          </div>
          <Link href="/" className="faint">← View website</Link>
          <Link href="/me/support" className="faint">💬 Help from our team</Link>
          <form action={signOutAction}>
            <button className="linklike" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
