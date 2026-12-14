import { CANCELLATION_POLICIES, CITIES, MAX_AREA_SQFT, MAX_SPACE_CAPACITY, MIN_AREA_SQFT, SPACE_TYPES, type AdminSpace, type Locality, type OwnerSpace } from '@elite/shared';
import { minutesLabel, SPACE_TYPE_LABELS } from '@/lib/format';
import { OwnerTerms } from '@/components/owner/OwnerTerms';
import { AccessNoteField } from '@/components/owner/AccessNoteField';

const POLICY_LABELS: Record<string, string> = {
  flexible: 'Flexible: full refund up to 24 hours before',
  moderate: 'Moderate: full refund up to 48 hours before, 50% up to 24 hours',
  strict: 'Strict: full refund up to 7 days before',
};

/** Short examples next to some activity tick boxes. */
const ACTIVITY_HINTS: Partial<Record<string, string>> = {
  events: 'weddings, birthdays, parties',
  workshop: 'classes, meetups',
};

const MIN_BOOKING = [30, 60, 90, 120, 180, 240];
/** Cleaning time after every booking: at least 15 minutes (Cleaning & readiness terms). */
const BUFFERS = [15, 30, 45, 60];

/**
 * The studio's main details. Used by "Add a studio" and the edit page, in the admin console and the owner dashboard.
 * Prices are not here: admins set them in "Customer prices by time" on the admin space page.
 */
export function StudioDetailsFields({ space, areas, admin = false }: { space?: OwnerSpace | AdminSpace; areas: Pick<Locality, 'name' | 'city'>[]; admin?: boolean }) {
  // Keep the studio's current area selectable even if it has since been switched off.
  const current = space && !areas.some((a) => a.name === space.locality && a.city === space.city) ? [{ name: space.locality, city: space.city }] : [];
  const options = [...current, ...areas];
  return (
    <div className="form-grid">
      <div className="field span-2">
        <label htmlFor="name">Space name</label>
        <input id="name" name="name" required minLength={3} maxLength={160} defaultValue={space?.name} placeholder="Elite Motion Studio" />
      </div>
      <fieldset className="field span-2 activity-picks">
        <legend>Activities this space suits <span className="req">*</span> <span className="faint">(tick all that apply)</span></legend>
        <div className="check-grid">
          {SPACE_TYPES.map((t) => (
            <label key={t} className="check">
              <input type="checkbox" name="activities" value={t} defaultChecked={space ? space.activities.includes(t) : false} /> {SPACE_TYPE_LABELS[t]}
              {ACTIVITY_HINTS[t] && <span className="faint"> ({ACTIVITY_HINTS[t]})</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="areaSqft">Area (sq ft) <span className="req">*</span></label>
        <input id="areaSqft" name="areaSqft" type="number" inputMode="numeric" required min={MIN_AREA_SQFT} max={MAX_AREA_SQFT} step={1} defaultValue={space?.areaSqft ?? ''} placeholder="800" />
      </div>
      <div className="field">
        <label htmlFor="capacity">How many people it seats <span className="req">*</span></label>
        <input id="capacity" name="capacity" type="number" inputMode="numeric" required min={1} max={MAX_SPACE_CAPACITY} step={1} defaultValue={space?.capacity ?? ''} placeholder="30" />
      </div>
      <div className="field">
        <label htmlFor="area">City and area</label>
        <select id="area" name="area" required defaultValue={space ? `${space.city}::${space.locality}` : ''}>
          <option value="" disabled>Choose a city and area</option>
          {CITIES.map((city) => {
            const inCity = options.filter((a) => a.city === city);
            return (
              <optgroup key={city} label={inCity.length ? `${city}` : `${city} (add areas first)`}>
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
      <div className="field">
        <label htmlFor="bufferMinutes">Cleaning time between bookings <span className="req">*</span></label>
        <select id="bufferMinutes" name="bufferMinutes" required defaultValue={space ? String(Math.max(15, space.bufferMinutes)) : ''}>
          {!space && <option value="" disabled>Choose cleaning time</option>}
          {BUFFERS.map((m) => <option key={m} value={m}>{`${m} min for cleaning`}</option>)}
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
      <AccessNoteField initial={space?.accessNote ?? null} />
      {!admin && (
        <div className="span-2 stack" style={{ gap: 10 }}>
          <OwnerTerms />
          <label className="check">
            <input type="checkbox" name="acceptTerms" value="yes" required defaultChecked={space?.ownerTermsAccepted ?? false} /> I accept the space owner terms above <span className="req">*</span>
          </label>
        </div>
      )}
      {/* Shortest booking: set by Elite Spaces (admins only); new spaces start at 1 hour. */}
      {admin && (
        <div className="field">
          <label htmlFor="minBookingMinutes">Shortest booking</label>
          <select id="minBookingMinutes" name="minBookingMinutes" defaultValue={String(space?.minBookingMinutes ?? 60)}>
            {MIN_BOOKING.map((m) => <option key={m} value={m}>{minutesLabel(m)}</option>)}
          </select>
        </div>
      )}
      {admin && (
        <div className="field">
          <label htmlFor="cancellationPolicy">Cancellation policy</label>
          <select id="cancellationPolicy" name="cancellationPolicy" defaultValue={space?.cancellationPolicy ?? 'moderate'}>
            {CANCELLATION_POLICIES.map((p) => <option key={p} value={p}>{POLICY_LABELS[p] ?? p}</option>)}
          </select>
        </div>
      )}
      <label className="check span-2">
        <input type="checkbox" name="instantBook" defaultChecked={space?.instantBook ?? true} /> Instant booking (no owner approval needed)
      </label>
    </div>
  );
}
