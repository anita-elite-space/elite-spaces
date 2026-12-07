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
      <div className="auth-box card stack">
        <h1 style={{ fontSize: '1.6rem', margin: 0 }}>Sign in</h1>
        <p className="muted" style={{ margin: 0 }}>We will send a 6-digit code to your mobile number.</p>
        <SignInForm next={safe} />
        <p className="faint" style={{ margin: 0 }}>
          By continuing you confirm you are 18 or older and agree to our <a href="/privacy">privacy policy</a>.
        </p>
      </div>
    </div>
  );
}
