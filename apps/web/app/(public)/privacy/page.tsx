import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy policy' };

// Placeholder. The final policy must be written (and reviewed) before launch, as required by
// India's DPDP Act and the app stores.
export default function PrivacyPage() {
  return (
    <div className="container section" style={{ maxWidth: 720 }}>
      <h1>Privacy policy</h1>
      <p className="alert alert-warn">Draft: the full privacy policy will be published before launch.</p>
      <p>We collect only what is needed to run bookings: your mobile number (to sign you in), your name if you add it, and your booking history.</p>
      <p>Accounts are for people aged 18 and over. We record when you confirmed this; we do not ask for your date of birth.</p>
      <h2>Deleting your account</h2>
      <p>
        You can delete your account at any time from <a href="/account">My account</a>. You are signed out at once and your profile is hidden.
        After 14 days we permanently delete your name, email, mobile number, talent profile and every file you uploaded (ID, selfie,
        audition, photos and videos). Signing in again within those 14 days cancels the deletion. Past booking and payment records are kept
        without your name or number where the law requires it.
      </p>
    </div>
  );
}
