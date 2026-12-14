import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PUBLIC_TALENT_BADGES, TALENT_AGREEMENT_VERSION, type MyTalentProfile } from '@elite/shared';
import { api, getMe } from '@/lib/api';
import { saveEmergencyContactsAction, submitMyTalentAction } from '@/lib/actions';
import { BADGE_LABELS, istDate, TALENT_STATUS_LABELS, TALENT_STATUS_TONE, talentDisplayName } from '@/lib/format';
import { TalentSelfForm } from '@/components/TalentSelfForm';
import { ConductGate } from '@/components/ConductGate';
import { EmergencyContactsFields } from '@/components/EmergencyContactsForm';
import type { EmergencyContact } from '@elite/shared';
import { VerificationPanel } from '@/components/VerificationPanel';
import { PortfolioManager } from '@/components/PortfolioManager';
import { requireTalentOpen } from '@/lib/launch';

export const metadata: Metadata = { title: 'My talent profile', robots: { index: false } };

const STEPS = [
  { key: 'draft', label: 'Profile' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under review' },
  { key: 'verified', label: 'Verified' },
];

/** Where the profile is in the flow, for the progress bar. */
function stepIndex(status: string) {
  if (status === 'verified' || status === 'suspended') return 3;
  if (status === 'under_review') return 2;
  if (status === 'submitted') return 1;
  return 0;
}

const STATUS_HELP: Record<string, string> = {
  draft: 'Fill in your profile, then accept the Talent Agreement and submit it for review.',
  submitted: 'Thanks! Our team reviews new talent within 48 hours. Your profile is locked while we review it.',
  under_review: 'Our team is reviewing your profile. We may call you for ID verification and an audition.',
  verified: 'You are verified! Customers can find you once you have the ID Verified badge.',
  changes_requested: 'Our team asked for some changes. Update your profile and submit it again.',
  rejected: 'Your application was not approved this time.',
  suspended: 'Your profile is suspended and hidden from customers. Contact our team.',
  blocked: 'This profile is blocked and cannot be submitted again.',
};

export default async function MyTalentPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; conduct_error?: string }> }) {
  await requireTalentOpen();
  const me = await getMe();
  if (!me) redirect('/signin?next=/me/talent');
  if (me.role === 'admin') {
    return (
      <div className="container section stack" style={{ maxWidth: 640 }}>
        <h1>Admins can’t be talent</h1>
        <p className="muted">
          You are signed in as an admin. To try the talent sign-up, sign out and sign in with a different mobile number.
          To manage talent profiles, use <Link href="/admin/talent">Admin → Talent</Link>.
        </p>
      </div>
    );
  }
  const sp = await searchParams;
  const { profile } = await api<{ profile: MyTalentProfile | null }>('/api/talent/me');
  const contacts = profile ? await api<{ items: EmergencyContact[] }>('/api/talent/me/emergency-contacts').then((r) => r.items).catch(() => []) : [];
  const gigCount = profile ? await api<{ count: number }>('/api/gigs/count').then((r) => r.count).catch(() => 0) : 0;
  const isPublic = profile?.status === 'verified' && (PUBLIC_TALENT_BADGES as readonly string[]).includes(profile.badge);
  const current = profile ? stepIndex(profile.status) : 0;

  return (
    <>
      <section className="page-hero">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="container stack" style={{ gap: 14, position: 'relative' }}>
          <span className="eyebrow-x">Elite Talent</span>
          <h1 className="page-hero-title">{profile ? <>Hi {talentDisplayName(profile)}</> : <>Create your <span className="grad-text">talent profile</span></>}</h1>
          {profile && (
            <div className="row" style={{ gap: 8 }}>
              <span className={`badge ${TALENT_STATUS_TONE[profile.status] ?? ''}`}>{TALENT_STATUS_LABELS[profile.status]}</span>
              {profile.badge !== 'basic' && <span className={`tier tier-${profile.badge}`}>{BADGE_LABELS[profile.badge]}</span>}
            </div>
          )}
        </div>
      </section>

      <div className="container section stack" style={{ gap: 20, maxWidth: 900 }}>
        {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
        {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}

        {profile && (
          <section className="card stack">
            <ol className="progress-steps">
              {STEPS.map((s, i) => (
                <li key={s.key} className={i < current ? 'done' : i === current ? 'now' : ''}>
                  <span className="dot">{i < current ? '✓' : i + 1}</span>
                  {s.label}
                </li>
              ))}
            </ol>
            <p className="muted" style={{ margin: 0 }}>{STATUS_HELP[profile.status]}</p>
            {profile.statusReason && <div className="alert alert-warn">Message from our team: {profile.statusReason}</div>}
            {profile.status === 'rejected' && profile.reapplyFrom && !profile.canSubmit && (
              <div className="alert alert-warn">You can apply again from {istDate(profile.reapplyFrom)}.</div>
            )}
            {isPublic && (
              <div className="row">
                <Link href={`/talent/${profile.slug}`} className="btn btn-ghost">See my public profile →</Link>
                <Link href="/me/gigs" className="btn btn-gradient">Gigs for you{gigCount > 0 ? ` (${gigCount} new)` : ''}</Link>
              </div>
            )}
          </section>
        )}

        <TalentSelfForm profile={profile} />

        {profile && (
          <form id="safety" action={saveEmergencyContactsAction} className="card stack">
            <h2 style={{ margin: 0 }}>Emergency contacts</h2>
            <p className="muted" style={{ margin: 0 }}>
              People our safety team can reach if something happens at an event. Private: customers never see them.
            </p>
            {contacts.length === 0 && (
              <div className="alert alert-warn">Add at least one emergency contact before you can apply to gigs or be booked.</div>
            )}
            <EmergencyContactsFields contacts={contacts} />
            <div><button className="btn" type="submit">Save emergency contacts</button></div>
          </form>
        )}

        {profile && <PortfolioManager items={profile.myPortfolio} blocked={profile.status === 'blocked'} />}

        {profile && <VerificationPanel profile={profile} />}

        {profile?.canSubmit && !me.conductAccepted && <ConductGate returnTo="/me/talent" error={sp.conduct_error} />}
        {profile?.canSubmit && me.conductAccepted && (
          <form action={submitMyTalentAction} className="card stack submit-card">
            <h2 className="form-step"><span>6</span> Submit for review</h2>
            <input type="hidden" name="agreementVersion" value={TALENT_AGREEMENT_VERSION} />
            <label className="check">
              <input type="checkbox" name="acceptAgreement" required />
              <span>
                I have read and accept the <Link href="/talent-agreement" target="_blank">Talent Agreement</Link>, including the
                non-circumvention clause, and I agree to be listed on Elite Spaces.
              </span>
            </label>
            <p className="faint" style={{ margin: 0 }}>
              After you submit, our team verifies your ID, may ask for a 60-second audition video, and reviews your profile within 48 hours.
            </p>
            <div><button className="btn btn-gradient btn-big" type="submit">Submit for review</button></div>
          </form>
        )}
      </div>
    </>
  );
}
