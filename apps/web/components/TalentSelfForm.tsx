import { CITIES, EVENT_TYPES, MAX_TEAM_SIZE, TALENT_CATEGORIES, TALENT_CITIES, type MyTalentProfile } from '@elite/shared';
import { saveMyTalentAction } from '@/lib/actions';
import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS, paiseToRupeesInput, TALENT_CATEGORY_EMOJI, TALENT_CATEGORY_LABELS } from '@/lib/format';

const rupeesValue = (p: number | null | undefined) => (p == null ? '' : paiseToRupeesInput(p));

/** The talent's own profile form (Phase 2). Disabled while the profile is under review or live. */
export function TalentSelfForm({ profile }: { profile: MyTalentProfile | null }) {
  const p = profile;
  const locked = Boolean(p && !p.canEdit);
  return (
    <form action={saveMyTalentAction} className="stack" style={{ gap: 20 }}>
      <input type="hidden" name="isNew" value={p ? '0' : '1'} />
      <fieldset disabled={locked} className="plain-fieldset stack" style={{ gap: 20 }}>
        <section className="card stack">
          <h2 className="form-step"><span>1</span> What do you do?</h2>
          <div className="category-picker">
            {TALENT_CATEGORIES.map((c) => (
              <label key={c} className="category-option">
                <input type="radio" name="category" value={c} defaultChecked={(p?.category ?? 'dancer') === c} />
                <span className="category-face">
                  <span className="category-emoji" aria-hidden>{TALENT_CATEGORY_EMOJI[c]}</span>
                  {TALENT_CATEGORY_LABELS[c]}
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="card stack">
          <h2 className="form-step"><span>2</span> Your name</h2>
          <div className="public-box stack">
            <strong>👀 Customers see only these</strong>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="stageName">Stage name (optional)</label>
                <input id="stageName" name="stageName" minLength={2} maxLength={80} defaultValue={p?.stageName ?? ''} placeholder="e.g. Neha Grooves" />
              </div>
              <div className="field">
                <label htmlFor="firstName">First name</label>
                <input id="firstName" name="firstName" required minLength={2} maxLength={60} pattern="[^\s]+" title="First name only, without the surname" defaultValue={p?.firstName ?? ''} placeholder="Neha" />
              </div>
            </div>
          </div>
          <div className="private-box stack">
            <strong>🔒 Private: only the Elite Spaces team sees this</strong>
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="legalName">Full legal name (as on your ID)</label>
                <input id="legalName" name="legalName" required minLength={2} maxLength={120} defaultValue={p?.legalName ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="contactEmail">Email (optional)</label>
                <input id="contactEmail" name="contactEmail" type="email" maxLength={190} defaultValue={p?.contactEmail ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="resumeUrl">Resume link (optional, https)</label>
                <input id="resumeUrl" name="resumeUrl" type="url" maxLength={500} defaultValue={p?.resumeUrl ?? ''} placeholder="https://drive.google.com/…" />
              </div>
            </div>
            <p className="faint" style={{ margin: 0 }}>Your mobile number is the one you signed in with. It is never shown to customers.</p>
          </div>
        </section>

        <section className="card stack">
          <h2 className="form-step"><span>3</span> Your profile</h2>
          <div className="alert alert-warn">
            🚫 Don’t add phone numbers, emails, links, Instagram/YouTube handles or “WhatsApp me”. All contact and payments go through Elite Spaces, and such text is refused.
          </div>
          <div className="form-grid">
            <div className="field span-2">
              <label htmlFor="headline">Headline</label>
              <input id="headline" name="headline" required minLength={5} maxLength={160} defaultValue={p?.headline ?? ''} placeholder="Contemporary and hip-hop dancer for shows and shoots" />
            </div>
            <div className="field span-2">
              <label htmlFor="styles">Styles</label>
              <input id="styles" name="styles" maxLength={255} defaultValue={p?.styles ?? ''} placeholder="Bollywood, contemporary, hip-hop" />
            </div>
            <div className="field">
              <label htmlFor="languages">Languages</label>
              <input id="languages" name="languages" maxLength={255} defaultValue={p?.languages ?? ''} placeholder="Marathi, Hindi, English" />
            </div>
            <div className="field">
              <label htmlFor="experienceYears">Years of experience</label>
              <input id="experienceYears" name="experienceYears" type="number" min={0} max={80} defaultValue={p?.experienceYears ?? ''} />
            </div>
            <div className="field span-2">
              <label htmlFor="bio">About you</label>
              <textarea id="bio" name="bio" rows={5} maxLength={5000} defaultValue={p?.bio ?? ''} placeholder="Your training, style and what makes your performance special." />
            </div>
            <div className="field span-2">
              <label htmlFor="pastEvents">Past events (optional)</label>
              <textarea id="pastEvents" name="pastEvents" rows={3} maxLength={3000} defaultValue={p?.pastEvents ?? ''} placeholder="Weddings, college fests, corporate annual days, music videos…" />
            </div>
          </div>
        </section>

        <section className="card stack">
          <h2 className="form-step"><span>4</span> Events, team and travel</h2>
          <fieldset className="plain-fieldset">
            <label>Events you perform at</label>
            <div className="perm-grid">
              {EVENT_TYPES.map((e) => (
                <label key={e} className="check">
                  <input type="checkbox" name="eventTypes" value={e} defaultChecked={p?.eventTypes.includes(e)} />
                  <span>{EVENT_TYPE_EMOJI[e]} {EVENT_TYPE_LABELS[e]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="city">Base city</label>
              <select id="city" name="city" defaultValue={p?.city ?? 'Pune'}>
                {TALENT_CITIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="teamSize">Team size (1 = solo)</label>
              <input id="teamSize" name="teamSize" type="number" min={1} max={MAX_TEAM_SIZE} defaultValue={p?.teamSize ?? 1} />
            </div>
          </div>
          <fieldset className="plain-fieldset">
            <label>Also travel to</label>
            <div className="row">
              {CITIES.filter((c) => c !== (p?.city ?? 'Pune')).map((c) => (
                <label key={c} className="check">
                  <input type="checkbox" name="travelCities" value={c} defaultChecked={p?.travelCities.includes(c)} />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="card stack">
          <h2 className="form-step"><span>5</span> Your price range</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="priceMin">From (₹ per event)</label>
              <input id="priceMin" name="priceMin" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={rupeesValue(p?.startingPricePaise)} placeholder="10000" />
            </div>
            <div className="field">
              <label htmlFor="priceMax">Up to (₹ per event)</label>
              <input id="priceMax" name="priceMax" inputMode="decimal" pattern="\d{1,7}(\.\d{1,2})?" defaultValue={rupeesValue(p?.priceMaxPaise)} placeholder="30000" />
            </div>
          </div>
          <p className="faint" style={{ margin: 0 }}>Our team agrees the final fee with you for each booking.</p>
        </section>

        {!locked && (
          <div className="row">
            <button className="btn btn-gradient btn-big" type="submit">{p ? 'Save changes' : 'Save my profile'}</button>
            <span className="faint">You can come back and edit until you submit.</span>
          </div>
        )}
      </fieldset>
    </form>
  );
}
