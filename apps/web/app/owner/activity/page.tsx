import Link from 'next/link';
import { OWNER_ACTIVITY_TYPES, type OwnerActivity, type OwnerSpace } from '@elite/shared';
import { api } from '@/lib/api';
import { istDateTime } from '@/lib/format';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Activity' };

const WHO: Record<OwnerActivity['who'], string> = { you: 'You', team: 'Elite Spaces team', customer: 'Customer', system: 'Automatic' };
const TYPE_LABELS: Record<string, string> = { '': 'Everything', space: 'Space changes', booking: 'Bookings', payout: 'Payouts' };
const isDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export default async function OwnerActivityPage({ searchParams }: { searchParams: Promise<{ space?: string; type?: string; from?: string; to?: string; before?: string }> }) {
  await requireOwnerPage('/owner/activity');
  const sp = await searchParams;
  const type = (OWNER_ACTIVITY_TYPES as readonly string[]).includes(sp.type ?? '') ? sp.type! : '';
  const filters = {
    ...(sp.space && /^\d{1,15}$/.test(sp.space) ? { spaceId: sp.space } : {}),
    ...(type ? { type } : {}),
    ...(isDate(sp.from) ? { from: sp.from! } : {}),
    ...(isDate(sp.to) ? { to: sp.to! } : {}),
  };
  const query = new URLSearchParams({ ...filters, ...(sp.before && /^\d{1,15}$/.test(sp.before) ? { before: sp.before } : {}) });
  const [{ items, nextBefore }, { items: spaces }] = await Promise.all([
    api<{ items: OwnerActivity[]; nextBefore: number | null }>(`/api/owner/activity?${query}`),
    api<{ items: OwnerSpace[] }>('/api/owner/spaces'),
  ]);
  // Page links keep the current filters (and drop "before" unless asked).
  const link = (patch: Record<string, string | undefined>) => {
    const all: Record<string, string | undefined> = { space: filters.spaceId, type: type || undefined, from: filters.from, to: filters.to, ...patch };
    const p = new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => Boolean(e[1])));
    return `/owner/activity${p.size ? `?${p}` : ''}`;
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">Activity</h1>
          <p className="page-sub">Everything that happened to your spaces, bookings and payouts, newest first.</p>
        </div>
      </div>

      <nav className="tabs" aria-label="Activity type" style={{ alignSelf: 'flex-start' }}>
        {['', ...OWNER_ACTIVITY_TYPES].map((t) => (
          <Link key={t || 'all'} href={link({ type: t || undefined, before: undefined })} className={`tab ${type === t ? 'on' : ''}`}>{TYPE_LABELS[t]}</Link>
        ))}
      </nav>

      <form className="filter-bar" method="get">
        {type && <input type="hidden" name="type" value={type} />}
        <div className="field">
          <label htmlFor="space">Space</label>
          <select id="space" name="space" defaultValue={sp.space ?? ''}>
            <option value="">All my spaces</option>
            {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">From</label>
          <input id="from" name="from" type="date" defaultValue={isDate(sp.from) ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="to">To</label>
          <input id="to" name="to" type="date" defaultValue={isDate(sp.to) ?? ''} />
        </div>
        <button className="btn btn-ghost" type="submit">Show</button>
        {(sp.space || sp.from || sp.to) && <Link href={type ? `/owner/activity?type=${type}` : '/owner/activity'} className="btn btn-ghost">Clear</Link>}
      </form>

      {items.length === 0 ? (
        <div className="empty-state"><p>No activity for these filters yet.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>When</th><th>Who</th><th>What</th><th>Space</th></tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="nowrap">{istDateTime(a.at)}</td>
                  <td><span className={`who-pill who-${a.who}`}>{WHO[a.who]}</span></td>
                  <td>
                    {a.text}
                    {a.bookingCode && <> · <span className="booking-code">{a.bookingCode}</span></>}
                  </td>
                  <td>{a.spaceId ? <Link href={`/owner/studios/${a.spaceId}`} className="strong-link">{a.spaceName}</Link> : <span className="faint">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextBefore && <Link href={link({ before: String(nextBefore) })} className="btn btn-ghost" style={{ alignSelf: 'flex-start' }}>Show older</Link>}
    </div>
  );
}
