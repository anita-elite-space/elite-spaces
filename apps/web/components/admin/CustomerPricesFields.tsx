'use client';
// Admin: customer prices per slot (what customers pay). "Suggest from owner's rates" sets each price so the owner
// still gets at least what they expect after our commission (owner rate / 0.85, rounded up to Rs 50).
// A warning shows when a price would give the owner less than the lowest they accept.
import { useState } from 'react';
import { COMMISSION_PERCENT, PRICE_SLOTS, RAZORPAY_FEE_BPS, type CustomerPrices, type OwnerRate, type PriceSlot } from '@elite/shared';
import { SLOT_LABELS } from '@/lib/format';

const keep = (100 - COMMISSION_PERCENT) / 100;
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** Rupees with paise when needed: 112.5 -> "₹112.50". */
const inr2 = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

export function CustomerPricesFields({ prices, ownerRates, basePerHourPaise, depositPaise }: { prices: CustomerPrices; ownerRates: OwnerRate[]; basePerHourPaise: number; depositPaise: number }) {
  const owner = new Map(ownerRates.map((r) => [r.slot, r]));
  const [values, setValues] = useState<Record<PriceSlot, string>>(
    () => Object.fromEntries(PRICE_SLOTS.map((s) => [s, prices[s] !== undefined ? String(prices[s]! / 100) : ''])) as Record<PriceSlot, string>,
  );
  const suggest = () =>
    setValues((v) =>
      Object.fromEntries(
        PRICE_SLOTS.map((s) => {
          const r = owner.get(s);
          return [s, r ? String(Math.ceil(r.expectedPaise / 100 / keep / 50) * 50) : v[s]];
        }),
      ) as Record<PriceSlot, string>,
    );

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row">
        <button type="button" className="btn btn-ghost btn-small" onClick={suggest} disabled={ownerRates.length === 0}>Suggest from owner&apos;s rates</button>
        <span className="faint">
          {basePerHourPaise > 0 ? `Any hourly slot left empty uses ${inr(basePerHourPaise / 100)} (your lowest hourly price).` : 'Set at least one hourly price: the space cannot go live without prices.'}
          The owner gets {100 - COMMISSION_PERCENT}% of what the customer pays; Elite Spaces keeps {COMMISSION_PERCENT}%, minus Razorpay’s fee of about {RAZORPAY_FEE_BPS / 100}% on each payment.
        </span>
      </div>
      <div className="field" style={{ maxWidth: 320 }}>
        <label htmlFor="deposit">Refundable security deposit (₹)</label>
        <span className="rate-input"><span>₹</span><input id="deposit" name="deposit" inputMode="numeric" defaultValue={String(depositPaise / 100)} /></span>
        <span className="faint">Paid with every booking and refunded 48 h after it if there is no damage. 0 = no deposit; raise it for spaces with expensive equipment.</span>
      </div>
      <div className="rates-table rates-5">
        <div className="rates-head">
          <span>Slot</span><span>Customer pays</span><span>Elite Spaces keeps</span><span>Owner gets</span><span>Owner&apos;s lowest</span>
        </div>
        {PRICE_SLOTS.map((s) => {
          const rupeesValue = Number(values[s]);
          const r = owner.get(s);
          const lowest = r ? (r.expectedPaise * (100 - r.maxDiscountPercent)) / 100 / 100 : null;
          const ownerGets = rupeesValue > 0 ? rupeesValue * keep : null;
          const tooLow = ownerGets !== null && lowest !== null && ownerGets < lowest;
          return (
            <div key={s} className="rates-row">
              <span className="rates-slot">
                <strong>{SLOT_LABELS[s].title}</strong>
                <span className="faint">{SLOT_LABELS[s].hint}</span>
              </span>
              <span className="rates-amount">
                <span className="rate-input">
                  <span>₹</span>
                  <input name={`price_${s}`} inputMode="numeric" value={values[s]} placeholder={s === 'half_day' || s === 'full_day' ? 'No package' : 'Lowest price'}
                    onChange={(e) => setValues((v) => ({ ...v, [s]: e.target.value.replace(/[^\d]/g, '') }))} aria-label={`${SLOT_LABELS[s].title} customer price`} />
                </span>
                <span className="faint">{SLOT_LABELS[s].unit}</span>
              </span>
              <span className="rates-lowest">
                {rupeesValue > 0 ? (
                  <>
                    <strong>{inr2((rupeesValue * COMMISSION_PERCENT) / 100)}</strong>
                    <span className="faint">≈ {inr2(Math.round(rupeesValue * (COMMISSION_PERCENT * 100 - RAZORPAY_FEE_BPS)) / 100 / 100)} after Razorpay fee</span>
                  </>
                ) : <span className="faint">—</span>}
              </span>
              <span>{ownerGets !== null ? inr2(Math.round(ownerGets * 100) / 100) : <span className="faint">—</span>}</span>
              <span className="rates-lowest">
                {lowest !== null ? inr(lowest) : <span className="faint">Not given</span>}
                {tooLow && <span className="hours-error">Below what the owner accepts</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
