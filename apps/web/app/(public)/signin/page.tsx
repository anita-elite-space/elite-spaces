import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/api';
import { SignInForm } from '@/components/SignInForm';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  if (await getMe()) redirect(safe);
  return (
    <div className="container">
      <div className="auth-split">
        <div className="auth-art">
          <div className="hero-glow g1" aria-hidden />
          <div className="hero-glow g2" aria-hidden />
          <div className="auth-art-inner">
            <span className="eyebrow-x">✨ Elite Spaces</span>
            <h2>
              Your stage is <span className="grad-text">waiting.</span>
            </h2>
            <p>Book dance floors, jam rooms, podcast booths and photo studios in Pune, Mumbai and Bengaluru.</p>
            <div className="auth-emojis" aria-hidden>💃 🎸 🎙️ 📸 🏋️</div>
          </div>
        </div>
        <div className="auth-box stack">
          <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Welcome 👋</h1>
          <p className="muted" style={{ margin: 0 }}>Sign in with your mobile number. We will send you a 6-digit code.</p>
          <SignInForm next={safe} />
          <p className="faint" style={{ margin: 0 }}>
            By continuing you confirm you are 18 or older and agree to our <a href="/privacy">privacy policy</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
