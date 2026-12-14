import Link from 'next/link';
import { SHOWCASE_ENABLED } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';
import { Logo } from '@/components/Logo';
import { MenuCloser } from '@/components/MenuCloser';
import { Icon } from '@/components/Icon';
import { unreadNotifications } from '@/lib/notifications';
import { firstName, formatPhone } from '@/lib/format';
import { getLaunch } from '@/lib/launch';

const SPACES_NAV = { href: '/spaces', label: 'Spaces', isNew: false, desc: 'Dance, music, podcast and photo spaces by the hour' };
const TALENT_NAV = [
  { href: '/talent', label: 'Talent', isNew: true, desc: 'Verified dancers, singers, DJs and anchors' },
  { href: '/talent/match', label: 'Get Matched', isNew: false, desc: 'Tell us about your event, we shortlist talent' },
  ...(SHOWCASE_ENABLED ? [{ href: '/showcase', label: 'Showcase', isNew: false, desc: 'Short videos from our talent' }] : []),
];

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [me, launch] = await Promise.all([getMe(), getLaunch()]);
  // Launch phases: talent links appear only once talent is open.
  const NAV = [SPACES_NAV, ...(launch.talentOpen ? TALENT_NAV : [])];
  // Unread replies from our support team (badge in the menu and on the chat button).
  const unread = me ? ((await api<{ unread: number }>('/api/support/unread').catch(() => null))?.unread ?? 0) : 0;
  const bellCount = me ? await unreadNotifications() : 0;
  // Help opens the FAQ chat first; from there "Chat with our team" opens the human support chat.
  const helpHref = '/help';
  // Staff (admin accounts, e.g. the BG team) get a short menu: no customer bookings, reports or support chats.
  const staff = me?.role === 'admin';
  // Studio owners sign up from /owner (sign-in first if needed); owners see their dashboard instead.
  const studioLink = me?.role === 'owner'
    ? { href: '/owner', label: 'Space dashboard', desc: 'Your bookings, calendar and spaces' }
    : me?.role === 'admin'
      ? null
      : { href: me ? '/owner' : '/signin?next=/owner', label: 'List your space', desc: 'Earn from your space’s free hours' };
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
            {!staff && <Link href={helpHref}>Help</Link>}
            {!me && launch.talentOpen && <Link href="/talent/join">Join as talent</Link>}
            {studioLink && <Link href={studioLink.href} className="nav-studio">{studioLink.label}</Link>}
          </nav>
          <div className="spacer" />
          {me && (
            <Link href={me.role === 'owner' ? '/owner/notifications' : me.role === 'admin' ? '/admin/notifications' : '/me/notifications'} className="icon-btn bell-btn" aria-label={bellCount ? `Notifications, ${bellCount} new` : 'Notifications'} title="Notifications">
              <Icon name="bell" size={21} />
              {bellCount > 0 && <span className="bell-count">{bellCount > 99 ? '99+' : bellCount}</span>}
            </Link>
          )}
          {me ? (
            // Personal links live in a menu under the name, grouped so they are easy to scan.
            <details className="user-menu">
              <summary className="user-chip" title="My account">
                {unread > 0 && <span className="user-badge" aria-label={`${unread} new support messages`}>{unread}</span>}
                <span className="user-dot" aria-hidden>{me.name ? me.name.trim().slice(0, 1).toUpperCase() : <Icon name="user" size={16} />}</span>
                <span className="user-name">{firstName(me.name) ?? 'My account'}</span>
                <span className="user-caret" aria-hidden>▾</span>
              </summary>
              <div className="user-menu-panel">
                <div className="user-menu-head">
                  <strong>{me.name ?? 'Your account'}</strong>
                  {!me.name && <Link href="/account" className="user-menu-addname">Add your name</Link>}
                  <span className="faint">{formatPhone(me.phone)}</span>
                </div>
                {staff ? (
                  <>
                    <Link href="/admin" className="nav-admin">Admin console</Link>
                    <Link href="/admin/notifications">
                      Notifications
                      {bellCount > 0 && <span className="badge badge-bad">{bellCount}</span>}
                    </Link>
                    <Link href="/account">Profile and settings</Link>
                  </>
                ) : (
                  <>
                    <span className="user-menu-label">Bookings</span>
                    <Link href="/bookings">My bookings</Link>
                    {launch.talentOpen && (
                      <>
                        <Link href="/me/matches">My match requests</Link>
                        {SHOWCASE_ENABLED && <Link href="/me/saved">Saved videos</Link>}
                        <span className="user-menu-label">Talent</span>
                        <Link href="/me/talent">My talent profile</Link>
                        <Link href="/me/gigs">Gigs for me</Link>
                      </>
                    )}
                    <span className="user-menu-label">Help</span>
                    <Link href="/me/notifications">
                      Notifications
                      {bellCount > 0 && <span className="badge badge-bad">{bellCount}</span>}
                    </Link>
                    <Link href="/me/support">
                      Support chats
                      {unread > 0 && <span className="badge badge-bad">{unread}</span>}
                    </Link>
                    <Link href="/me/reports">My reports</Link>
                    <span className="user-menu-label">Account</span>
                    <Link href="/account">Profile and settings</Link>
                    {me.role === 'owner' && <Link href="/owner">Space dashboard</Link>}
                    {me.role === 'renter' && <Link href="/owner">List your space</Link>}
                  </>
                )}
                <form action={signOutAction}>
                  <button className="user-menu-signout" type="submit">Sign out</button>
                </form>
              </div>
            </details>
          ) : (
            <Link href="/signin" className="btn btn-gradient btn-small">
              Sign in
            </Link>
          )}
          {/* Phones: the main links move into this menu. */}
          <details className="menu-toggle">
            <summary className="icon-btn" aria-label="Menu">
              <span className="menu-icon-open"><Icon name="menu" size={22} /></span>
              <span className="menu-icon-close"><Icon name="close" size={22} /></span>
            </summary>
            <nav className="menu-panel" aria-label="Main">
              <span className="menu-label">Explore</span>
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="menu-link">
                  <span className="menu-link-text">
                    <strong>{n.label}</strong>
                    <span>{n.desc}</span>
                  </span>
                  <span className="menu-link-go" aria-hidden><Icon name="next" size={16} /></span>
                </Link>
              ))}
              {studioLink && (
                <>
                  <span className="menu-label">For space owners</span>
                  <Link href={studioLink.href} className="menu-link">
                    <span className="menu-link-text">
                      <strong>{studioLink.label}</strong>
                      <span>{studioLink.desc}</span>
                    </span>
                    <span className="menu-link-go" aria-hidden><Icon name="next" size={16} /></span>
                  </Link>
                </>
              )}
              <div className="menu-actions">
                {staff ? (
                  <Link href="/admin" className="btn btn-gradient btn-block">Admin console</Link>
                ) : me ? (
                  <Link href="/bookings" className="btn btn-gradient btn-block">My bookings</Link>
                ) : (
                  <>
                    <Link href="/signin" className="btn btn-gradient btn-block">Sign in</Link>
                    {launch.talentOpen && <Link href="/talent/join" className="btn btn-ghost btn-block">Join as talent</Link>}
                  </>
                )}
                {!staff && <Link href={helpHref} className="btn btn-ghost btn-block"><Icon name="chat" size={18} /> Help &amp; support</Link>}
              </div>
            </nav>
          </details>
        </div>
      </header>
      <main>{children}</main>
      {/* Customer care chat, on every page. */}
      {!staff && (
        <Link href={helpHref} className="chat-fab">
          <Icon name="chat" size={20} />
          <span className="chat-fab-text">Chat with us</span>
          {unread > 0 && <span className="chat-fab-badge">{unread}</span>}
        </Link>
      )}
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack-sm">
            <Logo className="footer-brand" />
            <p className="footer-tag">Find your space. Unleash your talent.</p>
            <p className="footer-small">Creative spaces by the hour in Pune. More cities coming soon.</p>
          </div>
          <div className="stack-sm">
            <strong className="footer-head">Explore</strong>
            <Link href="/spaces?type=dance">Dance spaces</Link>
            <Link href="/spaces?type=music">Music rooms</Link>
            <Link href="/spaces?type=podcast">Podcast spaces</Link>
            <Link href="/spaces?type=photo">Photo spaces</Link>
            {launch.talentOpen && <Link href="/talent">Find talent</Link>}
            {launch.talentOpen && <Link href="/talent/join">Join as talent</Link>}
            <Link href="/owner">List your space</Link>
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
            <Link href="/terms">Terms of use</Link>
            <Link href="/talent-agreement">Talent Agreement</Link>
            <Link href="/code-of-conduct">Code of Conduct</Link>
          </div>
        </div>
        <div className="container footer-bottom">© Elite Spaces</div>
      </footer>
    </>
  );
}
