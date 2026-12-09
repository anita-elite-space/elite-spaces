import { CITIES, EVENT_TYPES, MAX_TEAM_SIZE, TALENT_CATEGORIES, TALENT_CITIES, type AdminTalent } from '@elite/shared';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, paiseToRupeesInput, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

/** Talent profile fields, used by "Add talent" and the edit page. */
export function TalentFields({ talent }: { talent?: AdminTalent }) {
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="public-box stack">
        <strong>👀 Public: customers see only these names</strong>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="stageName">Stage name (optional)</label>
            <input id="stageName" name="stageName" minLength={2} maxLength={80} defaultValue={talent?.stageName ?? ''} placeholder="e.g. DJ Riya Beats" />
          </div>
          <div className="field">
            <label htmlFor="firstName">First name (one word, no surname)</label>
            <input id="firstName" name="firstName" required minLength={2} maxLength={60} pattern="[^\s]+" title="First name only, without the surname" defaultValue={talent?.firstName ?? ''} placeholder="Riya" />
          </div>
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue={talent?.category ?? 'choreographer'}>
            {TALENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{TALENT_CATEGORY_EMOJI[c]} {TALENT_CATEGORY_LABELS[c]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="city">City</label>
          <select id="city" name="city" defaultValue={talent?.city ?? 'Pune'}>
            {TALENT_CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <p className="faint" style={{ margin: '4px 0 0' }}>Elite Talent launches in Pune. More cities later.</p>
        </div>
        <div className="field span-2">
          <label htmlFor="headline">Headline</label>
          <input id="headline" name="headline" required minLength={5} maxLength={160} defaultValue={talent?.headline} placeholder="Bollywood and sangeet choreographer" />
        </div>
        <div className="field">
          <label htmlFor="experienceYears">Years of experience</label>
          <input id="experienceYears" name="experienceYears" type="number" min={0} max={80} defaultValue={talent?.experienceYears ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="languages">Languages</label>
          <input id="languages" name="languages" maxLength={255} defaultValue={talent?.languages ?? ''} placeholder="Hindi, English, Marathi" />
        </div>
        <div className="field span-2">
          <label htmlFor="styles">Styles</label>
          <input id="styles" name="styles" maxLength={255} defaultValue={talent?.styles ?? ''} placeholder="Bollywood, contemporary, hip-hop" />
        </div>
        <div className="field">
          <label htmlFor="teamSize">Team size (1 = solo)</label>
          <input id="teamSize" name="teamSize" type="number" min={1} max={MAX_TEAM_SIZE} defaultValue={talent?.teamSize ?? 1} />
        </div>
        <div className="field">
          <label htmlFor="priceMax">Price up to (₹, optional)</label>
          <input id="priceMax" name="priceMax" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={talent?.priceMaxPaise != null ? paiseToRupeesInput(talent.priceMaxPaise) : ''} />
        </div>
        <div className="field">
          <label htmlFor="price">Starting price (₹, optional)</label>
          <input id="price" name="price" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={talent?.startingPricePaise != null ? paiseToRupeesInput(talent.startingPricePaise) : ''} placeholder="Empty = “price on request”" />
        </div>
        <div className="field">
          <label htmlFor="photoUrl">Profile photo link (https)</label>
          <input id="photoUrl" name="photoUrl" type="url" maxLength={500} defaultValue={talent?.photoUrl ?? ''} placeholder="https://…/photo.jpg" />
        </div>
        <div className="field span-2">
          <label htmlFor="bio">About (no phone numbers, emails or social handles)</label>
          <textarea id="bio" name="bio" rows={5} maxLength={5000} defaultValue={talent?.bio ?? ''} placeholder="Style, training, notable shows…" />
        </div>
      </div>

      <div className="field">
        <label htmlFor="pastEvents">Past events</label>
        <textarea id="pastEvents" name="pastEvents" rows={3} maxLength={3000} defaultValue={talent?.pastEvents ?? ''} />
      </div>

      <fieldset className="plain-fieldset">
        <label>Also travel to</label>
        <div className="row">
          {CITIES.filter((c) => c !== (talent?.city ?? 'Pune')).map((c) => (
            <label key={c} className="check">
              <input type="checkbox" name="travelCities" value={c} defaultChecked={talent?.travelCities.includes(c)} />
              <span>{c}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="plain-fieldset">
        <label>Events they perform at</label>
        <div className="perm-grid">
          {EVENT_TYPES.map((e) => (
            <label key={e} className="check">
              <input type="checkbox" name="eventTypes" value={e} defaultChecked={talent?.eventTypes.includes(e)} />
              <span>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="private-box stack">
        <strong>🔒 Private: only admins see this. Never shown to customers.</strong>
        <div className="form-grid">
          <div className="field span-2">
            <label htmlFor="legalName">Full legal name</label>
            <input id="legalName" name="legalName" required minLength={2} maxLength={120} defaultValue={talent?.legalName ?? ''} placeholder="Riya Sharma" />
          </div>
          <div className="field">
            <label htmlFor="contactPhone">Mobile number</label>
            <input id="contactPhone" name="contactPhone" inputMode="tel" defaultValue={talent?.contactPhone ?? ''} placeholder="98765 43210" />
          </div>
          <div className="field">
            <label htmlFor="contactEmail">Email</label>
            <input id="contactEmail" name="contactEmail" type="email" maxLength={190} defaultValue={talent?.contactEmail ?? ''} />
          </div>
          <div className="field span-2">
            <label htmlFor="resumeUrl">Resume link (https)</label>
            <input id="resumeUrl" name="resumeUrl" type="url" maxLength={500} defaultValue={talent?.resumeUrl ?? ''} placeholder="https://drive.google.com/…" />
          </div>
        </div>
        <label className="check">
          <input type="checkbox" name="consent" defaultChecked={Boolean(talent?.consentAt)} />
          <span>
            The talent has agreed to be listed on Elite Spaces
            <span className="faint perm-help">Required before verifying (privacy law). Unticking suspends a live profile.</span>
          </span>
        </label>
      </div>
    </div>
  );
}
