// Customer price list on a studio page: hourly prices by time of day and the packages.
import { FULL_DAY_HOURS, HALF_DAY_HOURS, hourlyRate, type CustomerPrices } from '@elite/shared';
import { rupees } from '@/lib/format';

export function PriceTable({ prices, basePerHourPaise }: { prices: CustomerPrices; basePerHourPaise: number }) {
  const hourly = [
    { label: 'Morning', hint: 'before 12 pm', paise: hourlyRate(prices, basePerHourPaise, 'morning') },
    { label: 'Afternoon', hint: '12 pm – 5 pm', paise: hourlyRate(prices, basePerHourPaise, 'afternoon') },
    { label: 'Evening', hint: 'from 5 pm', paise: hourlyRate(prices, basePerHourPaise, 'evening') },
    { label: 'Weekend', hint: 'Sat and Sun', paise: hourlyRate(prices, basePerHourPaise, 'weekend') },
  ];
  const packages = [
    prices.half_day !== undefined && { label: 'Half day', hint: `${HALF_DAY_HOURS} hours`, paise: prices.half_day },
    prices.full_day !== undefined && { label: 'Full day', hint: `${FULL_DAY_HOURS} hours`, paise: prices.full_day },
  ].filter(Boolean) as { label: string; hint: string; paise: number }[];
  const allSame = hourly.every((h) => h.paise === hourly[0].paise);
  if (allSame && packages.length === 0) return null;
  return (
    <div className="price-list">
      {!allSame && hourly.map((h) => (
        <div key={h.label} className="price-list-row">
          <span>{h.label} <span className="faint">{h.hint}</span></span>
          <strong>{rupees(h.paise)}<small>/hr</small></strong>
        </div>
      ))}
      {packages.map((p) => (
        <div key={p.label} className="price-list-row price-list-package">
          <span>{p.label} <span className="faint">{p.hint}</span></span>
          <strong>{rupees(p.paise)}</strong>
        </div>
      ))}
      <p className="faint" style={{ margin: 0 }}>You always get the best price: packages apply automatically when cheaper.</p>
    </div>
  );
}
