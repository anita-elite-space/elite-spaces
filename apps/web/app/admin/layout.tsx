import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/admin/AdminNav';
import { signOutAction } from '@/lib/actions';
import type { AdminDashboard } from '@elite/shared';
import { ADMIN_MENU, getAdmin, has } from '@/lib/admin';
import { api } from '@/lib/api';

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
  // Red badge on Enquiries: new "I'm interested" requests waiting for an admin.
  const counts = has(permissions, 'talent.manage', 'safety.manage', 'support.manage')
    ? await api<AdminDashboard>('/api/admin/dashboard').catch(() => null)
    : null;
  const badges: Record<string, number | undefined> = { '/admin/enquiries': counts?.newEnquiries, '/admin/matches': counts?.openMatches, '/admin/gigs': counts?.gigApplications, '/admin/safety': counts?.openIncidents, '/admin/support': counts?.supportWaiting };

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href="/admin" className="brand">
          <span className="logo-mark" aria-hidden>E</span>
          Elite <span>Spaces</span>
        </Link>
        <span className="admin-tag">Admin console</span>
        <AdminNav items={menu.map(({ href, label, icon }) => ({ href, label, icon, badge: badges[href] }))} />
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
