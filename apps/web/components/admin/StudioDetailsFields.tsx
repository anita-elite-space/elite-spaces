import { MAX_AREA_SQFT, MAX_SPACE_CAPACITY, MIN_AREA_SQFT, SPACE_TYPES, type AdminSpace, type OwnerSpace } from '@elite/shared';
import { SPACE_TYPE_LABELS } from '@/lib/format';
import { OwnerTerms } from '@/components/owner/OwnerTerms';
import { OwnerTermsPopup } from '@/components/owner/OwnerTermsPopup';
import { AccessNoteField } from '@/components/owner/AccessNoteField';
import { PincodeAreaField } from '@/components/PincodeAreaField';

/** Short examples next to some activity tick boxes. */
const ACTIVITY_HINTS: Partial<Record<string, string>> = {
  events: 'weddings, birthdays, parties',
  workshop: 'classes, meetups',
};

/** Cleaning time after every booking: at least 15 minutes (Cleaning & readiness terms). */
const BUFFERS = [15, 30, 45, 60];

/**
 * The studio's main details. Used by "Add a studio" and the edit page, in the admin console and the owner dashboard.
 * Prices are not here: admins set them in "Customer prices by time" on the admin space page. Shortest booking (1 hour)
 * and the cancellation policy (moderate) are standard for every space and not shown in the form.
 */
export function StudioDetailsFields({ space, admin = false }: { space?: OwnerSpace | AdminSpace; admin?: boolean }) {
  // City and area come from the pincode (PincodeAreaField).
  return (
    <div className="form-grid">
      <div className="field span-2">
        <label htmlFor="name">Space name</label>
        <input id="name" name="name" required minLength={3} maxLength={160} defaultValue={space?.name} placeholder="Elite Motion Studio" />
      </div>
      <fieldset className="field span-2 activity-picks">
        <legend>Activities this space suits <span className="req">*</span> <span className="faint">(tick all that apply)</span></legend>
        <div className="pill-picks">
          {SPACE_TYPES.map((t) => (
            <label key={t} className="pill-pick" title={ACTIVITY_HINTS[t]}>
              <input type="checkbox" name="activities" value={t} defaultChecked={space ? space.activities.includes(t) : false} />
              <span>{SPACE_TYPE_LABELS[t]}</span>
            </label>
          ))}
        </div>
        <span className="faint pill-hint">
          {SPACE_TYPES.filter((t) => ACTIVITY_HINTS[t]).map((t) => `${SPACE_TYPE_LABELS[t]} = ${ACTIVITY_HINTS[t]}.`).join(' ')}
        </span>
      </fieldset>
      <div className="field">
        <label htmlFor="areaSqft">Carpet area (sq ft) <span className="req">*</span></label>
        <input id="areaSqft" name="areaSqft" type="number" inputMode="numeric" required min={MIN_AREA_SQFT} max={MAX_AREA_SQFT} step={1} defaultValue={space?.areaSqft ?? ''} placeholder="800" />
        <span className="faint" style={{ fontSize: '0.8rem' }}>The usable floor area inside the walls (not built-up or super built-up area).</span>
      </div>
      <div className="field">
        <label htmlFor="capacity">How many people it seats <span className="req">*</span></label>
        <input id="capacity" name="capacity" type="number" inputMode="numeric" required min={1} max={MAX_SPACE_CAPACITY} step={1} defaultValue={space?.capacity ?? ''} placeholder="30" />
      </div>
      <PincodeAreaField initialPincode={space?.pincode ?? null} initialCity={space?.city} initialArea={space?.locality} />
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
        <div className="span-2">
          <OwnerTermsPopup withCheckbox defaultChecked={space?.ownerTermsAccepted ?? false}>
            <OwnerTerms />
          </OwnerTermsPopup>
        </div>
      )}
      <label className="check span-2">
        <input type="checkbox" name="instantBook" defaultChecked={space?.instantBook ?? true} /> Instant booking (no owner approval needed)
      </label>
    </div>
  );
}
