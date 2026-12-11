import { CANCELLATION_POLICIES, CITIES, SPACE_TYPES, type AdminSpace, type Locality, type OwnerSpace } from '@elite/shared';
import { minutesLabel, paiseToRupeesInput, SPACE_TYPE_LABELS } from '@/lib/format';

const POLICY_LABELS: Record<string, string> = {
  flexible: 'Flexible: full refund up to 24 hours before',
  moderate: 'Moderate: full refund up to 48 hours before, 50% up to 24 hours',
  strict: 'Strict: full refund up to 7 days before',
};

const MIN_BOOKING = [30, 60, 90, 120, 180, 240];
const BUFFERS = [0, 15, 30, 45, 60];

/**
 * The studio's main details. Used by "Add a studio" and the edit page, in the admin console and the owner dashboard.
 * The price field is for admins only: Elite Spaces sets what customers pay, owners never see it.
 */
export function StudioDetailsFields({ space, areas, showPrice = true }: { space?: OwnerSpace | AdminSpace; areas: Pick<Locality, 'name' | 'city'>[]; showPrice?: boolean }) {
  const price = space && 'pricePerHourPaise' in space ? space.pricePerHourPaise : 0;
  // Keep the studio's current area selectable even if it has since been switched off.
  const current = space && !areas.some((a) => a.name === space.locality && a.city === space.city) ? [{ name: space.locality, city: space.city }] : [];
  const options = [...current, ...areas];
  return (
    <div className="form-grid">
      <div className="field span-2">
        <label htmlFor="name">Studio name</label>
        <input id="name" name="name" required minLength={3} maxLength={160} defaultValue={space?.name} placeholder="Elite Motion Studio" />
      </div>
      <div className="field">
        <label htmlFor="spaceType">Activity</label>
        <select id="spaceType" name="spaceType" defaultValue={space?.spaceType ?? 'dance'}>
          {SPACE_TYPES.map((t) => <option key={t} value={t}>{SPACE_TYPE_LABELS[t]}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="area">City and area</label>
        <select id="area" name="area" required defaultValue={space ? `${space.city}::${space.locality}` : ''}>
          <option value="" disabled>Choose a city and area</option>
          {CITIES.map((city) => {
            const inCity = options.filter((a) => a.city === city);
            return (
              <optgroup key={city} label={inCity.length ? `📍 ${city}` : `📍 ${city} (add areas first)`}>
                {inCity.map((a) => (
                  <option key={`${a.city}::${a.name}`} value={`${a.city}::${a.name}`}>
                    {a.name}, {a.city}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </div>
      <div className="field span-2">
        <label htmlFor="address">Full address</label>
        <input id="address" name="address" required minLength={5} maxLength={255} defaultValue={space?.address} placeholder="Shop 4, 2nd floor, Baner Road, Pune 411045" />
      </div>
      <div className="field span-2">
        <label htmlFor="description">Description</label>
        <textarea id="description" name="description" rows={4} maxLength={5000} defaultValue={space?.description ?? ''} placeholder="Floor type, size, mirrors, sound system, parking…" />
      </div>
      {showPrice && (
        <div className="field">
          <label htmlFor="price">Price per hour (₹, what customers pay)</label>
          <input id="price" name="price" required inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={price > 0 ? paiseToRupeesInput(price) : ''} placeholder="600" />
          {space && price === 0 && <p className="faint" style={{ margin: '4px 0 0' }}>⚠️ Not set yet: the studio cannot go live without a price.</p>}
        </div>
      )}
      <div className="field">
        <label htmlFor="minBookingMinutes">Shortest booking</label>
        <select id="minBookingMinutes" name="minBookingMinutes" defaultValue={String(space?.minBookingMinutes ?? 60)}>
          {MIN_BOOKING.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="bufferMinutes">Gap between bookings</label>
        <select id="bufferMinutes" name="bufferMinutes" defaultValue={String(space?.bufferMinutes ?? 0)}>
          {BUFFERS.map((m) => <option key={m} value={m}>{m === 0 ? 'No gap' : `${m} min`}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="cancellationPolicy">Cancellation policy</label>
        <select id="cancellationPolicy" name="cancellationPolicy" defaultValue={space?.cancellationPolicy ?? 'moderate'}>
          {CANCELLATION_POLICIES.map((p) => <option key={p} value={p}>{POLICY_LABELS[p] ?? p}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="lat">Latitude (optional)</label>
        <input id="lat" name="lat" inputMode="decimal" defaultValue={space?.lat ?? ''} placeholder="18.5590" />
      </div>
      <div className="field">
        <label htmlFor="lng">Longitude (optional)</label>
        <input id="lng" name="lng" inputMode="decimal" defaultValue={space?.lng ?? ''} placeholder="73.7868" />
      </div>
      <label className="check span-2">
        <input type="checkbox" name="instantBook" defaultChecked={space?.instantBook ?? true} /> Instant booking (no owner approval needed)
      </label>
    </div>
  );
}
