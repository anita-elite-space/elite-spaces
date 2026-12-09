import { MAX_EMERGENCY_CONTACTS, type EmergencyContact } from '@elite/shared';

/** Up to 3 emergency contact rows. The form action and hidden fields come from the page using it. */
export function EmergencyContactsFields({ contacts }: { contacts: EmergencyContact[] }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      {Array.from({ length: MAX_EMERGENCY_CONTACTS }, (_, i) => {
        const c = contacts[i];
        return (
          <div key={i} className="contact-row">
            <input name={`name_${i}`} defaultValue={c?.name ?? ''} maxLength={120} placeholder={i === 0 ? 'Name (required)' : 'Name'} required={i === 0} aria-label={`Contact ${i + 1} name`} />
            <input name={`relation_${i}`} defaultValue={c?.relation ?? ''} maxLength={60} placeholder="Relationship (e.g. Mother)" required={i === 0} aria-label={`Contact ${i + 1} relationship`} />
            <input name={`phone_${i}`} defaultValue={c?.phone ?? ''} inputMode="tel" placeholder="Mobile number" required={i === 0} aria-label={`Contact ${i + 1} mobile`} />
          </div>
        );
      })}
    </div>
  );
}
