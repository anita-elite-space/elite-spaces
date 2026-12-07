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
      <p>You can delete your account from the app at any time. Accounts are for people aged 18 and over.</p>
    </div>
  );
}
