import Link from 'next/link';
import { getMe } from '@/lib/api';
import { signOutAction } from '@/lib/actions';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link href="/" className="brand">
            Elite <span>Spaces</span>
          </Link>
          <nav className="nav">
            <Link href="/spaces">Explore</Link>
            {me && <Link href="/bookings">My bookings</Link>}
            {me?.role === 'admin' && (
              <Link href="/admin" className="nav-admin">
                Admin
              </Link>
            )}
          </nav>
          <div className="spacer" />
          {me ? (
            <form action={signOutAction} className="row">
              <span className="faint">{me.name ?? me.phone}</span>
              <button className="btn btn-ghost btn-small" type="submit">
                Sign out
              </button>
            </form>
          ) : (
            <Link href="/signin" className="btn btn-small">
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="container row">
          <span>© Elite Spaces, Pune</span>
          <div className="spacer" />
          <Link href="/privacy">Privacy policy</Link>
        </div>
      </footer>
    </>
  );
}
