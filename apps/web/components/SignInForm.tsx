'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { requestOtpAction, verifyOtpAction } from '@/lib/actions';

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // Development only: the API returns the code because no SMS provider is connected yet.
  const [devCode, setDevCode] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const sendCode = () =>
    start(async () => {
      setError(null);
      const res = await requestOtpAction(phone);
      if (!res.ok) return setError(res.message);
      setStep('code');
      setDevCode(res.data.devCode ?? null);
      setInfo(`Code sent to ${phone}. It expires in 5 minutes.`);
    });

  const verify = () =>
    start(async () => {
      setError(null);
      const res = await verifyOtpAction(phone, code, next);
      if (!res.ok) return setError(res.message);
      router.replace(res.data.redirectTo);
      router.refresh();
    });

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === 'phone') sendCode();
        else verify();
      }}
    >
      {step === 'phone' ? (
        <div className="field">
          <label htmlFor="phone">Mobile number</label>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            autoFocus
          />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="code">6-digit code</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            required
            autoFocus
          />
        </div>
      )}
      {info && step === 'code' && <p className="alert alert-ok">{info}</p>}
      {devCode && step === 'code' && (
        <p className="alert alert-warn" role="status">
          Development: your code is <strong style={{ letterSpacing: '0.1em' }}>{devCode}</strong>{' '}
          <button type="button" className="linklike" onClick={() => setCode(devCode)}>Fill it in</button>
        </p>
      )}
      {error && <p className="alert alert-bad">{error}</p>}
      <button className="btn" type="submit" disabled={pending}>
        {pending ? 'Please wait…' : step === 'phone' ? 'Send code' : 'Verify and sign in'}
      </button>
      {step === 'code' && (
        <button
          type="button"
          className="linklike"
          onClick={() => {
            setStep('phone');
            setCode('');
            setError(null);
          }}
        >
          Use a different number
        </button>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>
        By continuing you agree to our <Link href="/terms">Terms of use</Link> and <Link href="/privacy">Privacy policy</Link>.
      </p>
    </form>
  );
}
