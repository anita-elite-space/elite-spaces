'use client';

import { useState } from 'react';
import { ACCESS_NOTE_MAX, ACCESS_NOTE_SUGGESTIONS } from '@elite/shared';

/**
 * "Key and entry": how customers get in (who to collect the key from). Tapping a suggestion adds it to the text,
 * which the owner can then edit. Customers see it only on a confirmed booking. No phone numbers or other contact
 * details (the API refuses them): customers contact Elite Spaces, and we contact the owner.
 */
export function AccessNoteField({ initial }: { initial: string | null }) {
  const [text, setText] = useState(initial ?? '');
  const add = (s: string) => {
    if (text.includes(s)) return;
    const next = text.trim() ? `${text.trim()} ${s}` : s;
    if (next.length <= ACCESS_NOTE_MAX) setText(next);
  };
  return (
    <div className="field span-2 stack" style={{ gap: 8 }}>
      <label htmlFor="accessNote">Key and entry: how customers get in <span className="req">*</span></label>
      <textarea
        id="accessNote"
        name="accessNote"
        rows={3}
        required
        maxLength={ACCESS_NOTE_MAX}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Who should the customer collect the key from, and where do they return it?"
      />
      <div className="le-suggest">
        <span className="hours-quick-label">Tap to add</span>
        <div className="hours-presets">
          {ACCESS_NOTE_SUGGESTIONS.filter((s) => !text.includes(s)).map((s) => (
            <button key={s} type="button" className="chip-btn" onClick={() => add(s)}>+ {s}</button>
          ))}
        </div>
      </div>
      <span className="faint">
        Customers see this only after their booking is confirmed. A first name is fine (e.g. “Ramesh at the gate”), but no phone
        numbers, emails or links: customers contact us, and we contact you.
      </span>
    </div>
  );
}
