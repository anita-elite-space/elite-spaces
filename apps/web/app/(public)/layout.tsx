import Link from 'next/link';
import { getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';
import { Logo } from '@/components/Logo';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  return (
    <>
      <header className="site-header">
        <div className="container">
          <Logo />
          <nav className="nav">
            <Link href="/spaces">Studios</Link>
            <Link href="/showcase">▶ Showcase</Link>
            <Link href="/talent" className="nav-new">
              Talent <span className="new-dot">New</span>
            </Link>
            {me && <Link href="/bookings">My bookings</Link>}
            <Link href={me && me.role !== 'admin' ? '/me/talent' : '/talent/join'}>{me && me.role !== 'admin' ? 'My talent profile' : 'Join as talent'}</Link>
            {me?.role === 'admin' && (
              <Link href="/admin" className="nav-admin">
                Admin
              </Link>
            )}
          </nav>
          <div className="spacer" />
          {me ? (
            <form action={signOutAction} className="row" style={{ gap: 10 }}>
              <Link href="/account" className="user-chip" title="My account">
                <span className="user-dot" aria-hidden>{(me.name ?? '🙂').slice(0, 1).toUpperCase()}</span>
                <span className="user-name">{me.name ?? me.phone}</span>
              </Link>
              <button className="btn btn-ghost btn-small" type="submit">
                Sign out
              </button>
            </form>
          ) : (
            <Link href="/signin" className="btn btn-gradient btn-small">
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack" style={{ gap: 8 }}>
            <Logo className="footer-brand" />
            <p className="footer-tag">Find your space. Unleash your talent.</p>
            <p className="footer-small">Creative studios by the hour in Pune, Mumbai and Bengaluru.</p>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <strong className="footer-head">Explore</strong>
            <Link href="/spaces?type=dance">💃 Dance studios</Link>
            <Link href="/spaces?type=music">🎸 Music rooms</Link>
            <Link href="/spaces?type=podcast">🎙️ Podcast studios</Link>
            <Link href="/spaces?type=photo">📸 Photo studios</Link>
            <Link href="/talent">🌟 Find talent</Link>
            <Link href="/talent/join">🎤 Join as talent</Link>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <strong className="footer-head">Elite Spaces</strong>
            {me && <Link href="/bookings">My bookings</Link>}
            {me && <Link href="/account">My account</Link>}
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/talent-agreement">Talent Agreement</Link>
          </div>
        </div>
        <div className="container footer-bottom">© Elite Spaces</div>
      </footer>
    </>
  );
}
