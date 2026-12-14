import Link from 'next/link';
import type { AdminDashboard } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { getAdmin, has, PERMISSION_LABELS, type Flash as FlashMessage } from '@/lib/admin';

export const metadata = { title: 'Dashboard' };

export default async function AdminHome({ searchParams }: { searchParams: Promise<FlashMessage> }) {
  const flash = await searchParams;
  const { me, permissions } = await getAdmin();
  const perms = permissions ?? [];
  const d = await api<AdminDashboard>('/api/admin/dashboard');

  const tiles = [
    ...(d.supportWaiting > 0
      ? [{ label: d.supportNew > 0 ? `Support chats waiting (${d.supportNew} new)` : 'Support chats waiting', value: d.supportWaiting, href: '/admin/support', tone: 'type-podcast' }]
      : []),
    ...(d.openIncidents > 0
      ? [{ label: d.overdueIncidents > 0 ? `Safety reports (${d.overdueIncidents} overdue)` : 'Safety reports open', value: d.openIncidents, href: '/admin/safety', tone: 'type-dance' }]
      : []),
    { label: 'Live spaces', value: d.studios.verified, href: '/admin/studios?status=verified', tone: 'type-fitness' },
    { label: 'With BG team', value: d.studios.pending_review, href: '/admin/properties', tone: 'type-podcast' },
    { label: 'Waiting for final approval', value: d.studios.bg_approved, href: '/admin/review', tone: 'type-podcast' },
    { label: 'Drafts', value: d.studios.draft, href: '/admin/studios?status=draft', tone: 'type-other' },
    { label: 'Suspended', value: d.studios.suspended, href: '/admin/studios?status=suspended', tone: 'type-dance' },
    { label: 'Active areas', value: d.areas, href: '/admin/areas', tone: 'type-music' },
    { label: 'Space owners', value: d.owners, href: '/admin/owners', tone: 'type-photo' },
    { label: 'Upcoming bookings', value: d.upcomingBookings, href: null, tone: 'type-workshop' },
    { label: 'Talent to review', value: d.talentToReview, href: '/admin/talent?status=submitted', tone: 'type-podcast' },
    { label: 'Live talent', value: d.publishedTalent, href: '/admin/talent?status=verified', tone: 'type-other' },
    { label: 'New enquiries', value: d.newEnquiries, href: '/admin/enquiries?status=new', tone: 'type-dance' },
    { label: 'Gig applications to review', value: d.gigApplications, href: '/admin/gigs?status=open', tone: 'type-music' },
    { label: d.overdueMatches > 0 ? `Match requests (${d.overdueMatches} overdue)` : 'Match requests waiting', value: d.openMatches, href: '/admin/matches', tone: 'type-podcast' },
  ];

  // Greeting by the hour in India.
  const hour = Number(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = me.name?.split(/\s+/)[0] ?? 'there';
  const today = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="stack">
      <section className="admin-hero">
        <div className="stack" style={{ gap: 6 }}>
          <span className="admin-hero-date">{today}</span>
          <h1 className="admin-hero-title">{greeting}, {firstName}</h1>
          <p className="admin-hero-sub">
            {d.studios.bg_approved > 0
              ? `${d.studios.bg_approved} space${d.studios.bg_approved === 1 ? ' is' : 's are'} waiting for final approval.`
              : d.studios.pending_review > 0
                ? `${d.studios.pending_review} space${d.studios.pending_review === 1 ? ' is' : 's are'} with the BG team.`
                : 'Everything is up to date. Find your space. Unleash your talent.'}
          </p>
        </div>
        <div className="row">
          {has(perms, 'studios.manage') && <Link href="/admin/studios/new" className="btn btn-white">+ Add a space</Link>}
          {has(perms, 'studios.review') && d.studios.bg_approved > 0 && (
            <Link href="/admin/review" className="btn btn-glass">Final approval →</Link>
          )}
          {has(perms, 'properties.verify') && d.studios.pending_review > 0 && (
            <Link href="/admin/properties" className="btn btn-glass">BG verification →</Link>
          )}
        </div>
      </section>
      <Flash {...flash} />
      <div className="stat-grid">
        {tiles.map((t) => {
          const body = (
            <>
              <div className="stat-value">{t.value}</div>
              <div className="stat-label">{t.label}</div>
            </>
          );
          return t.href ? (
            <Link key={t.label} href={t.href} className={`stat ${t.tone}`}>{body}</Link>
          ) : (
            <div key={t.label} className={`stat ${t.tone}`}>{body}</div>
          );
        })}
      </div>


      <div className="card stack">
        <h2 className="card-title">Your permissions</h2>
        {perms.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>You have no admin permissions yet. Ask a super admin to give you some.</p>
        ) : (
          <div className="perm-pills">
            {perms.map((p) => (
              <div key={p} className="perm-pill">
                <strong>{PERMISSION_LABELS[p].title}</strong>
                <span className="faint">{PERMISSION_LABELS[p].help}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
