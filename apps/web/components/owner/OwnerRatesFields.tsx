'use client';
// "Your expected rates": what the owner wants to EARN per slot (before Elite Spaces' commission) and the most
// they will discount it. Only the owner and our team see this; customers never do.
// Posts rate_<slot> (rupees) and disc_<slot> (percent); empty rows are left out.
import { useState } from 'react';
import { FULL_DAY_HOURS, HALF_DAY_HOURS, MAX_OWNER_DISCOUNT_PERCENT, PRICE_SLOTS, REQUIRED_PRICE_SLOTS, type OwnerRate, type PriceSlot } from '@elite/shared';
import { SLOT_LABELS } from '@/lib/format';

/** Typical hourly earnings in Pune by studio type (a starting point, not a rule). */
const TYPICAL: Record<string, [number, number]> = {
  dance: [400, 900],
  music: [500, 1200],
  podcast: [800, 2000],
  photo: [800, 2500],
  fitness: [300, 800],
  workshop: [500, 1500],
  events: [1500, 5000],
  other: [400, 1000],
};

/** From one hourly rate: evening +20 %, weekend +25 %, half day = 4 h -10 %, full day = 8 h -20 %; rounded to Rs 50. */
const FROM_HOURLY: Record<PriceSlot, { factor: number; discount: number }> = {
  morning: { factor: 1, discount: 10 },
  afternoon: { factor: 1, discount: 10 },
  evening: { factor: 1.2, discount: 5 },
  weekend: { factor: 1.25, discount: 5 },
  half_day: { factor: HALF_DAY_HOURS * 0.9, discount: 15 },
  full_day: { factor: FULL_DAY_HOURS * 0.8, discount: 20 },
};
const round50 = (n: number) => Math.max(100, Math.round(n / 50) * 50);
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

type Row = { rupees: string; discount: string };

export function OwnerRatesFields({ rates, spaceType, pricingTermsAccepted = false }: { rates: OwnerRate[]; spaceType: string; pricingTermsAccepted?: boolean }) {
  const [rows, setRows] = useState<Record<PriceSlot, Row>>(() => {
    const by = new Map(rates.map((r) => [r.slot, r]));
    return Object.fromEntries(
      PRICE_SLOTS.map((s) => {
        const r = by.get(s);
        return [s, { rupees: r ? String(r.expectedPaise / 100) : '', discount: r ? String(r.maxDiscountPercent) : '10' }];
      }),
    ) as Record<PriceSlot, Row>;
  });
  const [hourly, setHourly] = useState('');
  const typical = TYPICAL[spaceType] ?? TYPICAL.other;

  const set = (slot: PriceSlot, patch: Partial<Row>) => setRows((r) => ({ ...r, [slot]: { ...r[slot], ...patch } }));
  const fill = () => {
    const base = Number(hourly);
    if (!Number.isFinite(base) || base < 100) return;
    setRows(
      Object.fromEntries(PRICE_SLOTS.map((s) => [s, { rupees: String(round50(base * FROM_HOURLY[s].factor)), discount: String(FROM_HOURLY[s].discount) }])) as Record<PriceSlot, Row>,
    );
  };
  const missing = REQUIRED_PRICE_SLOTS.filter((s) => !(Number(rows[s].rupees) > 0));

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="hours-quick">
        <span className="hours-quick-label">Quick fill</span>
        <p className="faint" style={{ margin: 0 }}>
          Typical in Pune for this kind of space: <strong>{inr(typical[0])} – {inr(typical[1])}</strong> per hour.
          Type your usual hourly rate and we will suggest the rest. You can change every number.
        </p>
        <div className="hours-custom">
          <span className="rate-input">
            <span>₹</span>
            <input inputMode="numeric" value={hourly} onChange={(e) => setHourly(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 600" aria-label="Your usual hourly rate in rupees" />
          </span>
          <span className="faint">per hour</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={fill} disabled={!(Number(hourly) >= 100)}>Fill from my hourly rate</button>
        </div>
      </div>

      <div className="rates-table" role="table" aria-label="Your expected rates">
        <div className="rates-head" role="row">
          <span role="columnheader">Slot</span>
          <span role="columnheader">You expect to earn</span>
          <span role="columnheader">Max discount</span>
          <span role="columnheader">Lowest you accept</span>
        </div>
        {PRICE_SLOTS.map((s) => {
          const r = rows[s];
          const amount = Number(r.rupees);
          const disc = Number(r.discount);
          const lowest = amount > 0 ? (amount * (100 - disc)) / 100 : 0;
          const required = (REQUIRED_PRICE_SLOTS as readonly string[]).includes(s);
          const perHour = s === 'half_day' ? HALF_DAY_HOURS : s === 'full_day' ? FULL_DAY_HOURS : 0;
          return (
            <div key={s} className="rates-row" role="row">
              <span className="rates-slot" role="cell">
                <strong>{SLOT_LABELS[s].title}{required && <span className="rates-req"> *</span>}</strong>
                <span className="faint">{SLOT_LABELS[s].hint}</span>
              </span>
              <span role="cell" className="rates-amount">
                <span className="rate-input">
                  <span>₹</span>
                  <input
                    name={`rate_${s}`}
                    inputMode="numeric"
                    value={r.rupees}
                    onChange={(e) => set(s, { rupees: e.target.value.replace(/[^\d]/g, '') })}
                    placeholder={required ? 'Required' : 'Optional'}
                    aria-label={`${SLOT_LABELS[s].title} expected earning in rupees`}
                  />
                </span>
                <span className="faint">{SLOT_LABELS[s].unit}</span>
              </span>
              <span role="cell">
                <select name={`disc_${s}`} value={r.discount} onChange={(e) => set(s, { discount: e.target.value })} aria-label={`${SLOT_LABELS[s].title} maximum discount`}>
                  {Array.from({ length: MAX_OWNER_DISCOUNT_PERCENT / 5 + 1 }, (_, i) => i * 5).map((p) => (
                    <option key={p} value={p}>{p === 0 ? 'No discount' : `Up to ${p}%`}</option>
                  ))}
                </select>
              </span>
              <span role="cell" className="rates-lowest">
                {amount > 0 ? (
                  <>
                    <strong>{inr(lowest)}</strong>
                    {perHour > 0 && <span className="faint">≈ {inr(lowest / perHour)} an hour</span>}
                  </>
                ) : (
                  <span className="faint">—</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <div className="pricing-notice">
        <strong>Pricing &amp; offers</strong>
        <p>
          ELITE SPACES reserves the right to determine, modify, and display rental prices, promotional offers, and discounts for listed
          spaces on its platform, in accordance with the agreed commercial and settlement terms.
        </p>
        <label className="check">
          <input type="checkbox" name="acceptPricingTerms" value="yes" required defaultChecked={pricingTermsAccepted} /> I accept the Pricing &amp; offers terms <span className="req">*</span>
        </label>
      </div>
      {missing.length > 0 && (
        <p className="hours-error" style={{ margin: 0 }}>
          Add {missing.map((s) => SLOT_LABELS[s].title.toLowerCase()).join(', ')} rates before sending the space for review.
        </p>
      )}
    </div>
  );
}
