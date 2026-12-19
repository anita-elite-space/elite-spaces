import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL, LEGAL_IS_DRAFT } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy policy' };

// Written to match what the app actually collects and does (Digital Personal Data Protection Act, 2023).
// Have a lawyer review it, and update it whenever the app starts collecting or sharing something new.
export default function PrivacyPage() {
  return (
    <div className="container section legal" style={{ maxWidth: 760 }}>
      <h1>Privacy policy</h1>
      <p className="muted">Last updated: {LEGAL.lastUpdated}</p>
      {LEGAL_IS_DRAFT && <p className="alert alert-warn">Draft: business details are still being completed.</p>}

      <p>
        {LEGAL.businessName} (&ldquo;Elite Spaces&rdquo;, &ldquo;we&rdquo;) runs the Elite Spaces website and app, where people book creative spaces
        in India and space owners list them. This policy explains what personal data we collect, why, who we share it with, how long we
        keep it and your rights. We collect only what we need, and we never sell your data or use it for advertising.
      </p>

      <h2>1. What we collect</h2>
      <p><strong>Everyone with an account</strong></p>
      <ul>
        <li>Mobile number (to sign you in with a one-time code), and your name and email if you add them.</li>
        <li>That you confirmed you are 18 or older (we do not ask for your date of birth).</li>
        <li>Messages you send to our support team, and reports you make about a problem or safety concern.</li>
      </ul>
      <p><strong>When you book a space</strong></p>
      <ul>
        <li>Your bookings (space, date, time, booking code), payments and refunds. Card and UPI details are handled by Razorpay; we never see or store them.</li>
        <li>Photos you choose to add: check-in photos, and photos with a &ldquo;space not ready&rdquo; report. Location data in photos is removed.</li>
        <li>Your reply if a space owner reports damage, and your review of a space (shown with your first name only).</li>
      </ul>
      <p><strong>When you list a space (space owners)</strong></p>
      <ul>
        <li>Space details and address, photos (location data removed), opening hours and the rates you expect.</li>
        <li>
          To verify you and the property: your ID document and property documents (e.g. Index II or sale deed, rent agreement and owner&rsquo;s
          NOC, electricity bill) and an optional walkthrough video. From your ID we keep as data only its type and last 4 digits; the
          document files are stored privately. Our team may also take photos during a site visit.
        </li>
        <li>Your messages with our team about your space, and damage reports you make.</li>
      </ul>
      <p><strong>Automatically</strong></p>
      <ul>
        <li>Basic technical data our servers need to run safely: IP address, browser and time of requests (for security and to stop abuse).</li>
        <li>A record of important actions (for example who approved a space or opened a verification document), kept for security and accountability.</li>
        <li>Two sign-in cookies that keep you logged in. We do not use advertising or tracking cookies.</li>
        <li>Counts of which help questions were opened and whether they helped (no names or numbers).</li>
      </ul>

      <h2>2. Why we use it</h2>
      <ul>
        <li>To sign you in, run bookings and payments, process refunds, deposits and damage claims, and pay space owners.</li>
        <li>To verify space owners and their properties, so customers can trust the listings.</li>
        <li>To keep people safe, prevent fraud and misuse, and answer support requests.</li>
        <li>To send messages about your account and bookings (in the app, and by SMS for sign-in codes).</li>
        <li>To meet legal duties, for example tax and accounting records.</li>
      </ul>
      <p>We use your data on the basis of your consent when you create an account and use the service, and where the law allows or requires it.</p>

      <h2>3. Who can see it</h2>
      <ul>
        <li><strong>Space owners</strong> see only a customer&rsquo;s first name and booking code, never their phone, email, surname or payment details. All contact goes through our team.</li>
        <li><strong>Our team</strong> sees only what their role needs. Verification documents can be opened only by our verification team, and every opening is recorded.</li>
        <li><strong>Service providers</strong> who work for us under contract: Amazon Web Services (hosting and storage in Mumbai, India), Razorpay (payments), MSG91 (sign-in SMS). They may use the data only to provide their service to us.</li>
        <li><strong>Authorities</strong> when the law requires it, or to protect someone&rsquo;s safety.</li>
      </ul>
      <p>Your data is stored in India.</p>

      <h2>4. How long we keep it</h2>
      <ul>
        <li>Your account: until you delete it. After you ask, we remove your name, email, mobile number and every file you uploaded after 14 days (signing in again within 14 days cancels the deletion).</li>
        <li>Verification documents of a space: deleted 90 days after the space closes, or when the owner deletes their account.</li>
        <li>Booking, payment and refund records: kept as long as tax and accounting laws require, without your name or number after your account is deleted.</li>
        <li>Security records: kept as long as needed to protect the service and meet legal duties.</li>
      </ul>

      <h2>5. Your rights</h2>
      <p>Under India&rsquo;s Digital Personal Data Protection Act, 2023, you can:</p>
      <ul>
        <li>ask what personal data we hold about you and how we use it;</li>
        <li>correct or update it (most of it in <Link href="/account">Profile and settings</Link>);</li>
        <li>delete your account and data (<Link href="/account">Profile and settings → Delete account</Link>), and withdraw your consent;</li>
        <li>nominate someone to act for you if you are unable to;</li>
        <li>complain to our Grievance Officer (below), and then to the Data Protection Board of India.</li>
      </ul>

      <h2>6. Security</h2>
      <p>
        We protect your data with secure connections (HTTPS), private storage, role-based access for our team, virus checks on uploads, and
        records of who opened sensitive documents. No system is perfectly secure; if a breach affecting your data happens, we will tell you
        and the authorities as the law requires.
      </p>

      <h2>7. Children</h2>
      <p>Elite Spaces is for people aged 18 and over. We do not knowingly collect data from children.</p>

      <h2>8. Changes</h2>
      <p>We will update this policy when our service changes. Important changes will be shown in the app before they apply.</p>

      <h2>9. Contact and Grievance Officer</h2>
      <p>
        {LEGAL.businessName}, {LEGAL.address}.<br />
        Privacy questions: {LEGAL.privacyEmail}.<br />
        Grievance Officer: {LEGAL.grievanceOfficer}, {LEGAL.grievanceEmail}. We reply within 30 days.<br />
        You can also write to us in <Link href="/help">Help &amp; support</Link>.
      </p>
      <p className="faint">See also our <Link href="/terms">Terms of use</Link>.</p>
    </div>
  );
}
