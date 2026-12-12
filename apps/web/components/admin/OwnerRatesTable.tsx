// Admin view of the owner's expected earnings per slot (read-only). Helps set the customer price and plan offers
// without going below what the owner accepts. Customers never see these numbers.
import { FULL_DAY_HOURS, HALF_DAY_HOURS, PRICE_SLOTS, type OwnerRate } from '@elite/shared';
import { rupees, SLOT_LABELS } from '@/lib/format';

export function OwnerRatesTable({ rates, pricePerHourPaise }: { rates: OwnerRate[]; pricePerHourPaise: number }) {
  const by = new Map(rates.map((r) => [r.slot, r]));
  return (
    <section id="owner-rates" className="card stack">
      <h2 style={{ margin: 0 }}>Owner&apos;s expected rates</h2>
      <p className="faint" style={{ margin: 0 }}>
        What the owner wants to earn before our commission, and the biggest discount they accept. Only admins and the owner see this.
        {pricePerHourPaise > 0 && <> Current customer price: <strong>{rupees(pricePerHourPaise)}</strong> per hour.</>}
      </p>
      {rates.length === 0 ? (
        <div className="alert alert-warn">The owner has not added expected rates yet.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Slot</th><th>Owner expects</th><th>Max discount</th><th>Lowest accepted</th></tr>
            </thead>
            <tbody>
              {PRICE_SLOTS.map((s) => {
                const r = by.get(s);
                const hours = s === 'half_day' ? HALF_DAY_HOURS : s === 'full_day' ? FULL_DAY_HOURS : 0;
                const lowest = r ? Math.floor((r.expectedPaise * (100 - r.maxDiscountPercent)) / 100) : 0;
                return (
                  <tr key={s} className={r ? undefined : 'row-off'}>
                    <td><strong>{SLOT_LABELS[s].title}</strong><div className="faint">{SLOT_LABELS[s].hint}</div></td>
                    <td>{r ? <>{rupees(r.expectedPaise)} <span className="faint">{SLOT_LABELS[s].unit}</span></> : 'Not given'}</td>
                    <td>{r ? (r.maxDiscountPercent ? `${r.maxDiscountPercent}%` : 'None') : '—'}</td>
                    <td>
                      {r ? (
                        <>
                          {rupees(lowest)}
                          {hours > 0 && <div className="faint">≈ {rupees(Math.floor(lowest / hours))} an hour</div>}
                        </>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
