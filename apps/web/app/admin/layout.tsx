import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/admin/AdminNav';
import { signOutAction } from '@/lib/actions';
import { ADMIN_MENU, getAdmin, has } from '@/lib/admin';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Admin · Elite Spaces' }, robots: { index: false } };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { me, permissions } = await getAdmin();

  if (!permissions) {
    return (
      <div className="container section stack" style={{ alignItems: 'flex-start' }}>
        <h1>Admins only</h1>
        <p className="muted">This section is only for Elite Spaces admins. Your account ({me.phone}) is not an admin.</p>
        <Link href="/" className="btn">Back to the website</Link>
      </div>
    );
  }

  const menu = ADMIN_MENU.filter((item) => has(permissions, ...item.anyOf));

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href="/admin" className="brand">
          Elite <span>Spaces</span>
        </Link>
        <span className="admin-tag">Admin console</span>
        <AdminNav items={menu.map(({ href, label, icon }) => ({ href, label, icon }))} />
        <div className="spacer" />
        <div className="admin-me">
          <div className="row" style={{ gap: 10 }}>
            <span className="avatar" aria-hidden>{initials(me.name ?? 'Admin')}</span>
            <div style={{ minWidth: 0 }}>
              <div className="admin-me-name">{me.name ?? 'Admin'}</div>
              <div className="admin-me-phone">{me.phone}</div>
            </div>
          </div>
          <Link href="/" className="faint">← View website</Link>
          <form action={signOutAction}>
            <button className="linklike" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
