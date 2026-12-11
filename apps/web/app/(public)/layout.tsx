import Link from 'next/link';
import { SHOWCASE_ENABLED } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';
import { Logo } from '@/components/Logo';
import { MenuCloser } from '@/components/MenuCloser';

const NAV = [
  { href: '/spaces', label: 'Studios', icon: '🏢', isNew: false },
  { href: '/talent', label: 'Talent', icon: '🌟', isNew: true },
  { href: '/talent/match', label: 'Get Matched', icon: '🎯', isNew: false },
  ...(SHOWCASE_ENABLED ? [{ href: '/showcase', label: 'Showcase', icon: '▶', isNew: false }] : []),
];

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  // Unread replies from our support team (badge in the menu and on the chat button).
  const unread = me ? ((await api<{ unread: number }>('/api/support/unread').catch(() => null))?.unread ?? 0) : 0;
  const helpHref = me ? '/me/support' : '/signin?next=/me/support';
  return (
    <>
      <MenuCloser />
      <header className="site-header">
        <div className="container">
          <Logo />
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={n.isNew ? 'nav-new' : undefined}>
                {n.label}
                {n.isNew && <span className="new-dot">New</span>}
              </Link>
            ))}
            <Link href={helpHref}>Help</Link>
            {!me && <Link href="/talent/join">Join as talent</Link>}
          </nav>
          <div className="spacer" />
          {me ? (
            // Personal links live in a menu under the name, grouped so they are easy to scan.
            <details className="user-menu">
              <summary className="user-chip" title="My account">
                {unread > 0 && <span className="user-badge" aria-label={`${unread} new support messages`}>{unread}</span>}
                <span className="user-dot" aria-hidden>{(me.name ?? '🙂').slice(0, 1).toUpperCase()}</span>
                <span className="user-name">{me.name ?? me.phone}</span>
                <span className="user-caret" aria-hidden>▾</span>
              </summary>
              <div className="user-menu-panel">
                <div className="user-menu-head">
                  <strong>{me.name ?? 'Your account'}</strong>
                  <span className="faint">{me.phone}</span>
                </div>
                <span className="user-menu-label">Bookings</span>
                <Link href="/bookings">📅 My bookings</Link>
                <Link href="/me/matches">🎯 My match requests</Link>
                {SHOWCASE_ENABLED && <Link href="/me/saved">🔖 Saved videos</Link>}
                {me.role !== 'admin' && (
                  <>
                    <span className="user-menu-label">Talent</span>
                    <Link href="/me/talent">🌟 My talent profile</Link>
                    <Link href="/me/gigs">📋 Gigs for me</Link>
                  </>
                )}
                <span className="user-menu-label">Help</span>
                <Link href="/me/support">
                  💬 Support chats
                  {unread > 0 && <span className="badge badge-bad">{unread}</span>}
                </Link>
                <Link href="/me/reports">🚩 My reports</Link>
                <span className="user-menu-label">Account</span>
                <Link href="/account">👤 Profile and settings</Link>
                {me.role === 'owner' && <Link href="/owner">🏢 Studio dashboard</Link>}
                {me.role === 'admin' && <Link href="/admin" className="nav-admin">🛠️ Admin console</Link>}
                <form action={signOutAction}>
                  <button className="user-menu-signout" type="submit">🚪 Sign out</button>
                </form>
              </div>
            </details>
          ) : (
            <Link href="/signin" className="btn btn-gradient btn-small">
              Sign in
            </Link>
          )}
          {/* Phones: the main links move into this ☰ menu. */}
          <details className="menu-toggle">
            <summary className="icon-btn" aria-label="Menu">☰</summary>
            <nav className="menu-panel" aria-label="Main">
              {NAV.map((n) => <Link key={n.href} href={n.href}>{n.icon} {n.label}</Link>)}
              <Link href={helpHref}>💬 Help &amp; support</Link>
              {!me && <Link href="/talent/join">🎤 Join as talent</Link>}
              {!me && <Link href="/signin">🔑 Sign in</Link>}
            </nav>
          </details>
        </div>
      </header>
      <main>{children}</main>
      {/* Customer care chat, on every page. */}
      <Link href={helpHref} className="chat-fab">
        💬 <span className="chat-fab-text">Chat with us</span>
        {unread > 0 && <span className="chat-fab-badge">{unread}</span>}
      </Link>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack-sm">
            <Logo className="footer-brand" />
            <p className="footer-tag">Find your space. Unleash your talent.</p>
            <p className="footer-small">Creative studios by the hour in Pune. More cities coming soon.</p>
          </div>
          <div className="stack-sm">
            <strong className="footer-head">Explore</strong>
            <Link href="/spaces?type=dance">💃 Dance studios</Link>
            <Link href="/spaces?type=music">🎸 Music rooms</Link>
            <Link href="/spaces?type=podcast">🎙️ Podcast studios</Link>
            <Link href="/spaces?type=photo">📸 Photo studios</Link>
            <Link href="/talent">🌟 Find talent</Link>
            <Link href="/talent/join">🎤 Join as talent</Link>
            <Link href="/owner">🏢 List your studio</Link>
          </div>
          <div className="stack-sm">
            <strong className="footer-head">Help</strong>
            <Link href={helpHref}>Help &amp; support</Link>
            {me && <Link href="/bookings">My bookings</Link>}
            {me && <Link href="/account">My account</Link>}
            {me && <Link href="/report">Report a problem</Link>}
          </div>
          <div className="stack-sm">
            <strong className="footer-head">Legal</strong>
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/talent-agreement">Talent Agreement</Link>
            <Link href="/code-of-conduct">Code of Conduct</Link>
          </div>
        </div>
        <div className="container footer-bottom">© Elite Spaces</div>
      </footer>
    </>
  );
}
