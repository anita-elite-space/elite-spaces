import Link from 'next/link';
import { DAMAGE_STATUSES, type AdminDamageClaim } from '@elite/shared';
import { api } from '@/lib/api';
import { requirePagePermission } from '@/lib/admin';
import { DAMAGE_STATUS_TEXT, istDateTime, rupees } from '@/lib/format';

export const metadata = { title: 'Damage claims' };

export default async function DamageClaimsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePagePermission('/admin/damage', 'payments.manage');
  const sp = await searchParams;
  const status = (DAMAGE_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : '';
  const { items } = await api<{ items: AdminDamageClaim[] }>(`/api/admin/damage${status ? `?status=${status}` : ''}`);
  return (
    <div className="stack">
      <h1 className="admin-title">Damage claims</h1>
      <p className="muted" style={{ margin: 0 }}>Owners report damage to us; customers only see what you forward. Neither side ever gets the other’s details.</p>
      <nav className="tabs" aria-label="Status" style={{ alignSelf: 'flex-start' }}>
        <Link href="/admin/damage" className={`tab ${!status ? 'on' : ''}`}>Open</Link>
        {DAMAGE_STATUSES.map((s) => <Link key={s} href={`/admin/damage?status=${s}`} className={`tab ${status === s ? 'on' : ''}`}>{DAMAGE_STATUS_TEXT[s]}</Link>)}
      </nav>
      {items.length === 0 ? <div className="card muted">Nothing here.</div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Reported</th><th>Space and booking</th><th>Claimed</th><th>Status</th><th /></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td className="nowrap">{istDateTime(c.createdAt)}</td>
                  <td>{c.spaceName}<div className="faint"><span className="booking-code">{c.bookingCode}</span></div></td>
                  <td>{rupees(c.amountClaimedPaise)}</td>
                  <td>{DAMAGE_STATUS_TEXT[c.status]}</td>
                  <td><Link href={`/admin/damage/${c.id}`} className="btn btn-ghost btn-small">Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
