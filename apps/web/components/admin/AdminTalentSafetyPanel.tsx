import { POLICE_VERIFICATION_DAYS, type AdminPermission, type AdminTalent, type EmergencyContact } from '@elite/shared';
import { adminEmergencyContactsAction, policeAction } from '@/lib/admin-actions';
import { EmergencyContactsFields } from '@/components/EmergencyContactsForm';

/** "YYYY-MM-DD" N days from today in India. */
const istDatePlus = (days: number) => new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);

/** Police verification and emergency contacts (rules section 21). Only safety/verification admins can see or change them. */
export function AdminTalentSafetyPanel({ t, contacts, permissions }: { t: AdminTalent; contacts: EmergencyContact[] | null; permissions: AdminPermission[] }) {
  const allowed = permissions.includes('safety.manage') || permissions.includes('talent.kyc');
  const today = istDatePlus(0);
  const policeValid = Boolean(t.policeVerifiedUntil && t.policeVerifiedUntil >= today);
  const hidden = <input type="hidden" name="id" value={t.id} />;
  return (
    <section id="safety" className="card stack">
      <h2 style={{ margin: 0 }}>🛡️ Safety</h2>
      <div className="verify-grid">
        <div className="verify-block stack">
          <div className="row">
            <strong>Police verification</strong>
            {policeValid ? <span className="badge badge-ok">Valid until {t.policeVerifiedUntil}</span> : <span className="badge">{t.policeVerifiedUntil ? `Expired ${t.policeVerifiedUntil}` : 'Not verified'}</span>}
          </div>
          <p className="faint" style={{ margin: 0 }}>Needed for events with children. Check the police clearance certificate in person, then mark it here.</p>
          {t.policeNote && <span className="faint">Note: {t.policeNote}</span>}
          {allowed ? (
            <>
              <form action={policeAction} className="stack" style={{ gap: 8 }}>
                {hidden}
                <label className="faint" htmlFor="verifiedUntil">Valid until</label>
                <input id="verifiedUntil" name="verifiedUntil" type="date" required min={istDatePlus(1)} defaultValue={istDatePlus(POLICE_VERIFICATION_DAYS)} />
                <input name="note" required minLength={3} maxLength={500} placeholder="What you checked (e.g. PCC no., police station, date)" />
                <div><button className="btn btn-small" type="submit">🛡️ Mark police verified</button></div>
              </form>
              {t.policeVerifiedUntil && (
                <form action={policeAction} className="row">
                  {hidden}
                  <input type="hidden" name="remove" value="1" />
                  <input name="note" required minLength={3} maxLength={500} placeholder="Reason for removing" style={{ flex: 1, minWidth: 180 }} />
                  <button className="btn btn-danger btn-small" type="submit">Remove</button>
                </form>
              )}
            </>
          ) : (
            <span className="faint">Needs the “Safety team” or “View talent documents” permission to change.</span>
          )}
        </div>

        <div className="verify-block stack">
          <div className="row">
            <strong>🆘 Emergency contacts</strong>
            <span className={`badge ${t.emergencyContactCount > 0 ? 'badge-ok' : 'badge-warn'}`}>{t.emergencyContactCount} saved</span>
          </div>
          {t.emergencyContactCount === 0 && <p className="faint" style={{ margin: 0 }}>Required before this talent can apply to gigs or be shortlisted.</p>}
          {allowed && contacts ? (
            <form action={adminEmergencyContactsAction} className="stack" style={{ gap: 8 }}>
              {hidden}
              <EmergencyContactsFields contacts={contacts} />
              <div><button className="btn btn-small" type="submit">Save contacts</button></div>
              <span className="faint">Opening contacts is recorded in the audit log.</span>
            </form>
          ) : (
            <span className="faint">Contacts are visible only to the Safety team and ID-check admins.</span>
          )}
        </div>
      </div>
    </section>
  );
}
