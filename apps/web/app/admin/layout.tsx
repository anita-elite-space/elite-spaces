import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/admin/AdminNav';
import { signOutAction } from '@/lib/actions';
import { formatPhone } from '@/lib/format';
import type { AdminDashboard } from '@elite/shared';
import { ADMIN_MENU, getAdmin, has } from '@/lib/admin';
import { api } from '@/lib/api';
import { unreadNotifications } from '@/lib/notifications';
import { BackButton } from '@/components/BackButton';
import { LogoMark } from '@/components/LogoMark';
import { DashboardBack } from '@/components/DashboardBack';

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
        <BackButton href="/" label="Back to home" home />
      </div>
    );
  }

  const menu = ADMIN_MENU.filter((item) => has(permissions, ...item.anyOf));
  // Red badge on Enquiries: new "I'm interested" requests waiting for an admin.
  const counts = has(permissions, 'enquiries.manage', 'matches.manage', 'gigs.manage', 'safety.manage', 'support.manage', 'studios.review')
    ? await api<AdminDashboard>('/api/admin/dashboard').catch(() => null)
    : null;
  const bell = await unreadNotifications();
  const openReports = has(permissions, 'disputes.manage')
    ? (await api<{ items: unknown[] }>('/api/admin/disputes?status=open').catch(() => ({ items: [] }))).items.length
    : 0;
  const toVerify = has(permissions, 'properties.verify')
    ? (await api<{ items: unknown[] }>('/api/admin/properties?status=submitted').catch(() => ({ items: [] }))).items.length
    : 0;
  const damageOpen = has(permissions, 'damage.manage')
    ? (await api<{ items: { status: string }[] }>('/api/admin/damage').catch(() => ({ items: [] }))).items.filter((c) => ['with_team', 'accepted', 'disputed'].includes(c.status)).length
    : 0;
  const badges: Record<string, number | undefined> = { '/admin/review': counts?.studios.bg_approved, '/admin/damage': damageOpen, '/admin/properties': toVerify, '/admin/disputes': openReports, '/admin/notifications': bell, '/admin/enquiries': counts?.newEnquiries, '/admin/matches': counts?.openMatches, '/admin/gigs': counts?.gigApplications, '/admin/safety': counts?.openIncidents, '/admin/support': counts?.supportWaiting };

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href="/admin" className="brand">
          <LogoMark />
          Elite <span>Spaces</span>
        </Link>
        <span className="admin-tag">Admin console</span>
        <AdminNav items={menu.map(({ href, label }) => ({ href, label, badge: badges[href] }))} />
        <div className="spacer" />
        <div className="admin-me">
          <div className="row" style={{ gap: 10 }}>
            <span className="avatar" aria-hidden>{initials(me.name ?? 'Admin')}</span>
            <div style={{ minWidth: 0 }}>
              <div className="admin-me-name">{me.name ?? 'Admin'}</div>
              <div className="admin-me-phone">{formatPhone(me.phone)}</div>
            </div>
          </div>
          <BackButton href="/" label="Back to website" home />
          <form action={signOutAction}>
            <button className="btn btn-ghost btn-small btn-block" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="admin-main">
        <DashboardBack root="/admin" />
        {children}
      </main>
    </div>
  );
}
