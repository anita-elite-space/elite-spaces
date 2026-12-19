// The closing statement of a closed space: dates with Elite Spaces, the space's details, the owner's net earnings
// month by month (India time) and a closing message. Printable (Print / Save as PDF). No customer prices or details.
import { CLOSE_REASON_LABELS, type ClosingStatement } from '@elite/shared';
import { LogoMark } from '@/components/LogoMark';
import { PrintButton } from '@/components/PrintButton';
import { rupees, SPACE_TYPE_LABELS } from '@/lib/format';

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' });

export function ClosingStatementView({ st, ownerName }: { st: ClosingStatement; ownerName?: string | null }) {
  return (
    <article className="card stack statement">
      <header className="statement-head">
        <div className="row" style={{ gap: 10 }}>
          <LogoMark />
          <div>
            <strong className="statement-brand">Elite Spaces</strong>
            <div className="faint">Closing statement</div>
          </div>
        </div>
        <PrintButton />
      </header>

      <dl className="statement-facts">
        {ownerName && (<><dt>Space owner</dt><dd>{ownerName}</dd></>)}
        <dt>Space</dt>
        <dd><strong>{st.name}</strong><br />{st.address}, {st.locality}, {st.city}</dd>
        <dt>Details</dt>
        <dd>
          {st.activities.map((a) => SPACE_TYPE_LABELS[a]).join(', ')}
          {st.areaSqft ? ` · ${st.areaSqft.toLocaleString('en-IN')} sq ft carpet area` : ''}
          {st.capacity ? ` · seats ${st.capacity}` : ''}
        </dd>
        <dt>On Elite Spaces</dt>
        <dd>{st.liveFrom ? `from ${longDate(st.liveFrom)}` : 'Never went live'} to {longDate(st.closedAt)} (closed)</dd>
        {st.closeReason && (<><dt>Reason</dt><dd>{CLOSE_REASON_LABELS[st.closeReason]}</dd></>)}
      </dl>

      <section className="stack" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Your earnings, month by month</h2>
        {st.months.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No completed bookings while this space was with us.</p>
        ) : (
          <table className="table statement-table">
            <thead>
              <tr><th>Month</th><th className="num">Bookings</th><th className="num">Your earnings</th></tr>
            </thead>
            <tbody>
              {st.months.map((m) => (
                <tr key={m.month}><td>{monthName(m.month)}</td><td className="num">{m.bookings}</td><td className="num">{rupees(m.earningsPaise)}</td></tr>
              ))}
            </tbody>
            <tfoot>
              <tr><th>Total</th><th className="num">{st.totalBookings}</th><th className="num">{rupees(st.totalEarningsPaise)}</th></tr>
            </tfoot>
          </table>
        )}
        <p className="faint" style={{ margin: 0 }}>
          Your earnings are after Elite Spaces&apos; commission, refunds and payment fees charged to the space, plus any damage
          compensation, counted the same way as your weekly payouts. Anything still owed is paid in your next weekly payout.
        </p>
      </section>

      <section className="statement-message">
        <p style={{ margin: 0 }}>
          Thank you for hosting with Elite Spaces. <strong>{st.name}</strong> is now closed: it no longer appears in search
          or takes bookings. Your past bookings, payouts and reviews stay in your dashboard. If you list a space with us
          again, we will be happy to have you back.
        </p>
      </section>
      <p className="faint" style={{ margin: 0 }}>Statement made on {longDate(new Date().toISOString())}. Questions? Use Help &amp; support.</p>
    </article>
  );
}
