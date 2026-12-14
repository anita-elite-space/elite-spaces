import type { Metadata } from 'next';
import Link from 'next/link';
import { getMe } from '@/lib/api';
import { TALENT_CATEGORY_LABELS } from '@/lib/format';
import { requireTalentOpen } from '@/lib/launch';

const TALENT_HERO_TEXT: Record<string, string> = {
  choreographer: 'Sangeet, stage and wedding routines',
  dancer: 'Performances for events and shoots',
  singer: 'Live vocals for weddings and parties',
  musician: 'Solo and band performances',
  dj: 'Sets for parties and office events',
  anchor: 'Hosting for stage shows and events',
};

export const metadata: Metadata = {
  title: 'Join as talent',
  description: 'Choreographers, dancers, singers, musicians, DJs and anchors in Pune: get verified and get booked through Elite Spaces.',
};

const BENEFITS = [
  { title: 'Guaranteed payment', text: 'Customers pay us upfront. You get paid within 2 working days after the event.' },
  { title: 'Regular bookings', text: 'Weddings, office events, shoots and stage shows across Pune.' },
  { title: 'Badges that build trust', text: 'Grow from ID Verified to Pro and Elite as you perform.' },
  { title: '0% commission to start', text: 'Join in our first 3 months and pay no commission during the launch offer.' },
  { title: 'We handle the rest', text: 'Quotes, payments and an event-day coordinator. You focus on performing.' },
  { title: 'Lower fee on repeat clients', text: 'Only 15% commission when the same customer books you again.' },
];

const STEPS = [
  'Sign in with your mobile number',
  'Create your profile and choose your category',
  'Accept the Talent Agreement and submit',
  'We verify your ID and may ask for a 60-second audition',
  'Get verified and start receiving bookings',
];

export default async function JoinTalentPage() {
  await requireTalentOpen();
  const me = await getMe();
  const isAdmin = me?.role === 'admin';
  const start = me ? '/me/talent' : `/signin?next=${encodeURIComponent('/me/talent')}`;
  return (
    <>
      <section className="hero-x">
        <div className="hero-glow g1" aria-hidden />
        <div className="hero-glow g2" aria-hidden />
        <div className="hero-glow g3" aria-hidden />
        <div className="container hero-grid">
          <div className="stack hero-copy" style={{ gap: 22 }}>
            <span className="eyebrow-x">For performers in Pune</span>
            <h1 className="hero-title">
              Your talent.
              <br />
              <span className="grad-text">Our stage.</span>
            </h1>
            <p className="hero-sub">Join Elite Talent: get verified, get discovered and get paid for weddings, office events, shoots and shows.</p>
            {isAdmin ? (
              <div className="admin-note">
                You are signed in as an <strong>admin</strong>. Admin accounts can’t have a talent profile. To try joining as talent,
                sign out and sign in with a different mobile number.
              </div>
            ) : (
              <div className="row">
                <Link href={start} className="btn btn-white btn-big">Start my profile →</Link>
                {!me && <span className="hero-sub" style={{ fontSize: '0.9rem' }}>Free · sign in with your mobile number</span>}
              </div>
            )}
          </div>
          <div className="hero-collage" aria-hidden>
            {(['choreographer', 'dancer', 'singer', 'musician', 'dj', 'anchor'] as const).map((c, i) => (
              <div key={c} className="bubble">
                <span className="bubble-num">{String(i + 1).padStart(2, '0')}</span>
                <span className="bubble-label">{TALENT_CATEGORY_LABELS[c]}</span>
                <span className="bubble-text">{TALENT_HERO_TEXT[c]}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section-x">
        <div className="container">
          <div className="section-head center">
            <span className="kicker">Why Elite Talent</span>
            <h2>Built for performers</h2>
          </div>
          <div className="steps-x">
            {BENEFITS.map((b) => (
              <div key={b.title} className="step-x">
                <h3>{b.title}</h3>
                <p className="muted">{b.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section-x section-tint">
        <div className="container">
          <div className="section-head center">
            <span className="kicker">How to join</span>
            <h2>Five simple steps</h2>
          </div>
          <ol className="join-steps">
            {STEPS.map((s, i) => (
              <li key={s}>
                <span className="join-num">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container">
        <div className="cta-band">
          <div>
            <h2>Ready to perform?</h2>
            <p>It takes about 10 minutes. You can save and finish later.</p>
          </div>
          {!isAdmin && <Link href={start} className="btn btn-white btn-big">Start my profile →</Link>}
        </div>
      </section>
    </>
  );
}
