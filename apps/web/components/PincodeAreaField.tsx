'use client';
// The space's pincode, city and area. Typing the 6 digits fills in the city and area (from the official pincode
// list and the areas our team links to each pincode); the owner can change both and can list in any city. A pincode
// we don't know is fine too: the owner types the city and area. Sends the fields "pincode", "city" and "locality".
import { useEffect, useRef, useState, useTransition } from 'react';
import type { PincodeLookup } from '@elite/shared';
import { getPincodeAction } from '@/lib/actions';

export function PincodeAreaField({ initialPincode, initialCity, initialArea }: { initialPincode: string | null; initialCity?: string; initialArea?: string }) {
  const [pincode, setPincode] = useState(initialPincode ?? '');
  const [lookup, setLookup] = useState<PincodeLookup | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [city, setCity] = useState(initialCity ?? '');
  const [area, setArea] = useState(initialArea ?? '');
  const [loading, start] = useTransition();
  // The saved pincode is looked up only to show its areas; it must not overwrite the saved city and area.
  const firstRun = useRef(Boolean(initialPincode && initialCity && initialArea));

  useEffect(() => {
    if (!/^\d{6}$/.test(pincode)) {
      setLookup(null);
      setNotFound(false);
      return;
    }
    start(async () => {
      const res = await getPincodeAction(pincode);
      const keep = firstRun.current;
      firstRun.current = false;
      if (!res.ok) {
        setLookup(null);
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setLookup(res.data);
      if (keep) return;
      setCity(res.data.city);
      if (res.data.suggestedArea) setArea(res.data.suggestedArea);
    });
  }, [pincode]);

  const areas = lookup?.areas ?? [];
  const help = loading
    ? 'Looking up…'
    : notFound
      ? 'This pincode is not in our list. Please check it, then type the city and area.'
      : lookup
        ? `Post office: ${lookup.postOffices.split(', ')[0]}`
        : 'City and area fill in from the pincode. You can change them.';

  return (
    <>
      <div className="field">
        <label htmlFor="pincode">Pincode <span className="req">*</span></label>
        <input
          id="pincode"
          name="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          required
          pattern="\d{6}"
          title="Enter the 6-digit pincode"
          maxLength={6}
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="411045"
          aria-describedby="pincode-help"
        />
        <span id="pincode-help" className="faint" style={{ fontSize: '0.8rem' }}>{help}</span>
      </div>
      <div className="field">
        <label htmlFor="pin-city">City <span className="req">*</span></label>
        <input id="pin-city" name="city" value={city} onChange={(e) => setCity(e.target.value)} required minLength={2} maxLength={80} autoComplete="address-level2" placeholder="Pune" />
      </div>
      <div className="field">
        <label htmlFor="pin-area">Area / locality <span className="req">*</span></label>
        <input id="pin-area" name="locality" value={area} onChange={(e) => setArea(e.target.value)} required minLength={2} maxLength={120} list="pin-area-list" placeholder="Baner" />
        {areas.length > 0 && (
          <datalist id="pin-area-list">
            {areas.map((a) => <option key={a.id} value={a.name} />)}
          </datalist>
        )}
        {areas.length > 1 && <span className="faint" style={{ fontSize: '0.8rem' }}>This pincode covers more than one area: choose yours from the list or type it.</span>}
      </div>
    </>
  );
}
