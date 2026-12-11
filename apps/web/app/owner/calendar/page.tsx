import Link from 'next/link';
import type { AvailabilityBlock, OwnerBooking, OwnerSpace } from '@elite/shared';
import { Flash } from '@/components/admin/Flash';
import { api } from '@/lib/api';
import { istTime, STATUS_LABELS, WEEKDAYS } from '@/lib/format';
import { addBlockAction, removeBlockAction } from '@/lib/owner-actions';
import { requireOwnerPage } from '@/lib/owner';

export const metadata = { title: 'Calendar' };

/** YYYY-MM-DD of a moment, in India time. */
const istDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
/** Calendar arithmetic on plain dates (no time zone involved). */
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (day: string) => {
  const wd = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, wd === 0 ? -6 : 1 - wd);
};
const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

type Entry = { kind: 'booking'; at: string; b: OwnerBooking } | { kind: 'block'; at: string; k: AvailabilityBlock };

export default async function OwnerCalendarPage({ searchParams }: { searchParams: Promise<{ space?: string; week?: string; ok?: string; error?: string }> }) {
  await requireOwnerPage('/owner/calendar');
  const sp = await searchParams;
  const { items: spaces } = await api<{ items: OwnerSpace[] }>('/api/owner/spaces');
  if (spaces.length === 0) {
    return (
      <div className="stack">
        <h1 className="admin-title">🗓️ Calendar</h1>
        <div className="empty-state">
          <span aria-hidden>🗓️</span>
          <p>Add a studio first; its bookings and blocked times show here.</p>
          <Link href="/owner/studios/new" className="btn btn-gradient">+ Add a studio</Link>
        </div>
      </div>
    );
  }
  const space = spaces.find((s) => String(s.id) === sp.space) ?? spaces[0];
  const today = istDay(new Date());
  const week = mondayOf(sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const from = new Date(`${week}T00:00:00+05:30`).toISOString();
  const to = new Date(`${addDays(week, 7)}T00:00:00+05:30`).toISOString();

  const [{ items: bookings }, { items: blocks }] = await Promise.all([
    api<{ items: OwnerBooking[] }>(`/api/owner/bookings?${new URLSearchParams({ spaceId: String(space.id), from, to })}`),
    api<{ items: AvailabilityBlock[] }>(`/api/owner/spaces/${space.id}/blocks`),
  ]);
  const byDay = new Map<string, Entry[]>(days.map((d) => [d, []]));
  for (const b of bookings) if (!['cancelled', 'refunded'].includes(b.status)) byDay.get(istDay(new Date(b.startsAt)))?.push({ kind: 'booking', at: b.startsAt, b });
  for (const k of blocks) byDay.get(istDay(new Date(k.startsAt)))?.push({ kind: 'block', at: k.startsAt, k });
  for (const list of byDay.values()) list.sort((a, b) => a.at.localeCompare(b.at));

  const here = `/owner/calendar?space=${space.id}&week=${week}`;
  const weekLink = (d: string) => `/owner/calendar?space=${space.id}&week=${d}`;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="admin-title">🗓️ Calendar</h1>
          <p className="page-sub">Bookings and blocked times for one week. Block time for private use or maintenance so nobody can book it.</p>
        </div>
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      <div className="row">
        {spaces.length > 1 && (
          <nav className="tabs" aria-label="Studio">
            {spaces.map((s) => (
              <Link key={s.id} href={`/owner/calendar?space=${s.id}&week=${week}`} className={`tab ${s.id === space.id ? 'on' : ''}`}>{s.name}</Link>
            ))}
          </nav>
        )}
        <div className="spacer" />
        <div className="row" style={{ gap: 6 }}>
          <Link href={weekLink(addDays(week, -7))} className="btn btn-ghost btn-small" aria-label="Previous week">←</Link>
          <Link href={weekLink(mondayOf(today))} className="btn btn-ghost btn-small">This week</Link>
          <Link href={weekLink(addDays(week, 7))} className="btn btn-ghost btn-small" aria-label="Next week">→</Link>
        </div>
      </div>
      <p className="faint" style={{ margin: 0 }}>{dayLabel(days[0])} – {dayLabel(days[6])} · {space.name}</p>

      <div className="week-grid">
        {days.map((d) => {
          const entries = byDay.get(d) ?? [];
          const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
          return (
            <section key={d} className={`week-day ${d === today ? 'is-today' : ''}`} aria-label={dayLabel(d)}>
              <header>
                <span>{WEEKDAYS[wd]}</span>
                <strong>{dayLabel(d)}</strong>
              </header>
              {entries.length === 0 && <p className="week-empty">Free</p>}
              {entries.map((e) =>
                e.kind === 'booking' ? (
                  <div key={e.b.id} className={`week-item booking-${e.b.status}`}>
                    <strong>{istTime(e.b.startsAt)}–{istTime(e.b.endsAt)}</strong>
                    <span>{e.b.renter.firstName ?? 'Customer'} · {e.b.code}</span>
                    <span className="faint">{e.b.status === 'awaiting_owner' ? '⏳ Request' : STATUS_LABELS[e.b.status]}</span>
                  </div>
                ) : (
                  <div key={`k${e.k.id}`} className="week-item is-block">
                    <strong>{istTime(e.k.startsAt)}–{istTime(e.k.endsAt)}</strong>
                    <span>🚫 {e.k.reason ?? 'Blocked'}</span>
                    <form action={removeBlockAction}>
                      <input type="hidden" name="spaceId" value={space.id} />
                      <input type="hidden" name="blockId" value={e.k.id} />
                      <input type="hidden" name="back" value={here} />
                      <button className="linklike" type="submit">Remove</button>
                    </form>
                  </div>
                ),
              )}
            </section>
          );
        })}
      </div>

      <form action={addBlockAction} className="card stack">
        <h2 className="card-title">🚫 Block time</h2>
        <input type="hidden" name="spaceId" value={space.id} />
        <input type="hidden" name="back" value={here} />
        <div className="block-form">
          <div className="field">
            <label htmlFor="date">Date</label>
            <input id="date" name="date" type="date" required min={today} defaultValue={days.find((d) => d >= today) ?? today} />
          </div>
          <div className="field">
            <label htmlFor="from">From</label>
            <select id="from" name="from" defaultValue="10:00">{times.map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="to">To</label>
            <select id="to" name="to" defaultValue="12:00">{[...times.slice(1), '23:59'].map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="reason">Reason (only you see it)</label>
            <input id="reason" name="reason" maxLength={190} placeholder="Private use, maintenance…" />
          </div>
        </div>
        <div className="row">
          <button className="btn" type="submit">Block this time</button>
          <span className="faint">You cannot block time that is already booked.</span>
        </div>
      </form>
    </div>
  );
}
