'use client';
// Tap-to-add editor for a studio's equipment and house rules. Posts the same field as the old textarea
// (one item per line, "Name x 2" for quantities), so the server code is unchanged.
import { useState } from 'react';

interface Item { name: string; quantity: number }

const COMMON_EQUIPMENT = ['Air conditioning', 'Wi-Fi', 'Washroom', 'Drinking water', 'Parking'];
const EQUIPMENT_BY_TYPE: Record<string, string[]> = {
  dance: ['Mirror wall', 'Sprung wooden floor', 'Sound system', 'Bluetooth speaker', 'Ballet barre', 'Changing room', 'Yoga mats'],
  music: ['Drum kit', 'Keyboard', 'Guitar amp', 'Bass amp', 'PA system', 'Microphone', 'Mic stand', 'Mixer', 'Headphones', 'Acoustic treatment'],
  podcast: ['Podcast microphone', 'Headphones', 'Audio interface', 'Camera', 'Ring light', 'Softbox lights', 'Green screen', 'Sofa', 'Acoustic panels'],
  photo: ['Backdrop paper', 'Cyclorama wall', 'Softbox lights', 'Strobe lights', 'LED panels', 'Light stands', 'Reflectors', 'Makeup mirror', 'Changing room', 'Props'],
  fitness: ['Yoga mats', 'Dumbbells', 'Kettlebells', 'Resistance bands', 'Mirror wall', 'Sound system', 'Changing room'],
  workshop: ['Chairs', 'Tables', 'Projector', 'Whiteboard', 'Sound system', 'Microphone'],
  events: ['Chairs', 'Round tables', 'Stage', 'Sound system', 'Microphone', 'Decor lighting', 'Air conditioning', 'Generator backup', 'Parking', 'Changing room'],
  other: ['Chairs', 'Tables', 'Sound system'],
};
/** The full catalogue, shown under "Show more options". */
const EQUIPMENT_GROUPS: { label: string; items: string[] }[] = [
  { label: 'Sound', items: ['Speakers', 'Subwoofer', 'Mixer', 'Microphone', 'Wireless microphone', 'Mic stand', 'Headphones', 'Audio interface', 'DJ console', 'Bluetooth speaker', 'PA system'] },
  { label: 'Music instruments', items: ['Drum kit', 'Electronic drum kit', 'Keyboard', 'Piano', 'Acoustic guitar', 'Electric guitar', 'Bass guitar', 'Guitar amp', 'Bass amp', 'Cajón', 'Tabla', 'Harmonium'] },
  { label: 'Lights & camera', items: ['Ring light', 'Softbox lights', 'LED panels', 'Strobe lights', 'Light stands', 'Reflectors', 'Camera', 'Tripod', 'Green screen', 'Backdrop paper', 'Cyclorama wall', 'Teleprompter', 'Monitor / TV screen'] },
  { label: 'Floor & fitness', items: ['Mirror wall', 'Sprung wooden floor', 'Ballet barre', 'Yoga mats', 'Dumbbells', 'Kettlebells', 'Resistance bands', 'Foam rollers', 'Skipping ropes'] },
  { label: 'Furniture', items: ['Chairs', 'Tables', 'Sofa', 'Bean bags', 'Stools', 'Whiteboard', 'Projector', 'Projector screen', 'Makeup mirror', 'Clothes rack'] },
  { label: 'Facilities', items: ['Air conditioning', 'Wi-Fi', 'Washroom', 'Changing room', 'Drinking water', 'Parking', 'Power backup', 'Lift', 'Wheelchair access', 'Lockers', 'Waiting area', 'First aid kit'] },
];
/** Facilities have no quantity (one "Wi-Fi", not "Wi-Fi x 2"). */
const NO_QUANTITY = new Set(EQUIPMENT_GROUPS.find((g) => g.label === 'Facilities')!.items.map((x) => x.toLowerCase()).concat(['acoustic treatment', 'acoustic panels', 'sprung wooden floor', 'mirror wall', 'cyclorama wall', 'green screen']));
const hasQuantity = (name: string) => !NO_QUANTITY.has(name.trim().toLowerCase());

const RULE_SUGGESTIONS = [
  'No outside shoes on the floor',
  'No food or drinks inside',
  'No smoking or alcohol',
  'Please arrive on time; your slot ends on time',
  'Leave the space as you found it',
  'Handle equipment with care; damage is charged',
  'Children must be with an adult',
  'No loud music after 10 pm',
  'Pets are not allowed',
  'Switch off lights and AC when you leave',
];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "2 Speakers" or "Speaker x 2" -> { name: "Speakers", quantity: 2 }. */
function parseItem(raw: string): Item | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  let m = /^(\d{1,3})\s*[x×]?\s+(.+)$/i.exec(text);
  if (m) return { name: m[2], quantity: Math.max(1, Number(m[1])) };
  m = /^(.*?)\s*[x×]\s*(\d{1,3})$/i.exec(text);
  if (m) return { name: m[1], quantity: Math.max(1, Number(m[2])) };
  return { name: text, quantity: 1 };
}

export function ListEditor({
  kind,
  initial,
  spaceType = 'other',
  max,
}: {
  kind: 'equipment' | 'rules';
  initial: Item[];
  spaceType?: string;
  max: number;
}) {
  const isEquipment = kind === 'equipment';
  const [items, setItems] = useState<Item[]>(initial);
  const [draft, setDraft] = useState('');
  const [showAll, setShowAll] = useState(false);
  const full = items.length >= max;

  const suggestions = (isEquipment ? [...(EQUIPMENT_BY_TYPE[spaceType] ?? EQUIPMENT_BY_TYPE.other), ...COMMON_EQUIPMENT] : RULE_SUGGESTIONS)
    .filter((s, i, all) => all.findIndex((x) => same(x, s)) === i)
    .filter((s) => !items.some((it) => same(it.name, s)));

  const add = (list: Item[]) =>
    setItems((cur) => {
      const next = [...cur];
      for (const it of list) {
        if (next.length >= max) break;
        const found = next.find((x) => same(x.name, it.name));
        if (found) found.quantity = isEquipment && hasQuantity(found.name) ? Math.min(999, found.quantity + it.quantity) : 1;
        else next.push({ name: it.name.slice(0, isEquipment ? 120 : 255), quantity: isEquipment ? it.quantity : 1 });
      }
      return next;
    });

  const addDraft = () => {
    // Equipment: commas separate items ("2 Speakers, mike, sofa"). Rules may contain commas, so one rule at a time.
    const parts = isEquipment ? draft.split(/[,\n;]/) : draft.split('\n');
    const parsed = parts.map((p) => (isEquipment ? parseItem(p) : p.trim() ? { name: p.trim(), quantity: 1 } : null)).filter((x): x is Item => x !== null);
    if (parsed.length) add(parsed);
    setDraft('');
  };

  const setQty = (i: number, q: number) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, quantity: Math.min(999, Math.max(1, q)) } : it)));
  const remove = (i: number) => setItems((cur) => cur.filter((_, j) => j !== i));
  const value = items.map((it) => (isEquipment && hasQuantity(it.name) && it.quantity > 1 ? `${it.name} x ${it.quantity}` : it.name)).join('\n');

  return (
    <div className="list-editor">
      {/* What the form submits: one item per line, as before. */}
      <textarea name={kind} value={value} readOnly hidden />

      {items.length === 0 ? (
        <p className="faint" style={{ margin: 0 }}>{isEquipment ? 'No equipment added yet.' : 'No house rules yet.'} Tap a suggestion below or type your own.</p>
      ) : (
        <ul className="le-items">
          {items.map((it, i) => (
            <li key={`${it.name}-${i}`} className="le-item">
              <span className="le-name">{it.name}</span>
              {isEquipment && hasQuantity(it.name) && (
                <span className="le-qty" aria-label={`Quantity of ${it.name}`}>
                  <button type="button" onClick={() => setQty(i, it.quantity - 1)} disabled={it.quantity <= 1} aria-label="One less">−</button>
                  <span>{it.quantity}</span>
                  <button type="button" onClick={() => setQty(i, it.quantity + 1)} aria-label="One more">+</button>
                </span>
              )}
              <button type="button" className="le-remove" onClick={() => remove(i)} aria-label={`Remove ${it.name}`}>✕</button>
            </li>
          ))}
        </ul>
      )}

      <div className="le-add">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // do not submit the form; add the item instead
              addDraft();
            }
          }}
          placeholder={isEquipment ? 'Add your own, e.g. 2 Speakers, Sofa' : 'Add your own rule'}
          maxLength={isEquipment ? 400 : 255}
          disabled={full}
          aria-label={isEquipment ? 'Add equipment' : 'Add a rule'}
        />
        <button type="button" className="btn btn-ghost btn-small" onClick={addDraft} disabled={full || !draft.trim()}>Add</button>
      </div>
      {full && <p className="faint" style={{ margin: 0 }}>That is the maximum of {max}. Remove one to add another.</p>}

      {!full && suggestions.length > 0 && (
        <div className="le-suggest">
          <span className="hours-quick-label">{isEquipment ? 'Suggested for this space' : 'Tap to add'}</span>
          <div className="hours-presets">
            {suggestions.map((s) => (
              <button key={s} type="button" className="chip-btn" onClick={() => add([{ name: s, quantity: 1 }])}>+ {s}</button>
            ))}
          </div>
        </div>
      )}

      {isEquipment && !full && (
        <div className="le-suggest">
          <button type="button" className="btn btn-ghost btn-small" style={{ alignSelf: 'flex-start' }} onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
            {showAll ? 'Hide more options' : 'Show more options'}
          </button>
          {showAll &&
            EQUIPMENT_GROUPS.map((g) => {
              const left = g.items.filter((x) => !items.some((it) => same(it.name, x)));
              if (left.length === 0) return null;
              return (
                <div key={g.label} className="le-group">
                  <span className="hours-quick-label">{g.label}</span>
                  <div className="hours-presets">
                    {left.map((x) => (
                      <button key={x} type="button" className="chip-btn" onClick={() => add([{ name: x, quantity: 1 }])}>+ {x}</button>
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
