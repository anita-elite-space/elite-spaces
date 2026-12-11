import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/api';
import { updateProfileAction } from '@/lib/actions';
import { istDate } from '@/lib/format';

export const metadata: Metadata = { title: 'My account', robots: { index: false } };

const LANGUAGE_LABELS = { en: 'English', hi: 'हिन्दी (Hindi)', mr: 'मराठी (Marathi)' } as const;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; restored?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/account');
  const sp = await searchParams;
  const initial = (me.name ?? '🙂').slice(0, 1).toUpperCase();

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div className="row" style={{ gap: 16 }}>
          <span className="account-avatar" aria-hidden>{initial}</span>
          <div>
            <h1 className="page-title">{me.name ?? 'Welcome!'}</h1>
            <p className="page-sub">{me.phone} · Profile and settings</p>
          </div>
        </div>
      </div>
      <div className="stack" style={{ gap: 20, maxWidth: 760 }}>
        {sp.restored && (
          <div className="alert alert-ok" role="status">🎉 Welcome back! Your account deletion was cancelled and everything is restored.</div>
        )}
        {sp.error && <div className="alert alert-bad" role="alert">{sp.error}</div>}
        {sp.ok && <div className="alert alert-ok" role="status">{sp.ok}</div>}

        <form action={updateProfileAction} className="card stack">
          <h2 className="card-title">Profile</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" maxLength={120} defaultValue={me.name ?? ''} placeholder="Your name" />
            </div>
            <div className="field">
              <label htmlFor="email">Email (optional)</label>
              <input id="email" name="email" type="email" maxLength={190} defaultValue={me.email ?? ''} placeholder="you@example.com" />
            </div>
            <div className="field">
              <label htmlFor="phone">Mobile number</label>
              <input id="phone" value={me.phone} readOnly disabled />
            </div>
            <div className="field">
              <label htmlFor="language">Preferred language</label>
              <select id="language" name="language" defaultValue={me.language}>
                {Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>{label}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="faint" style={{ margin: 0 }}>
            {me.ageConfirmedAt ? `You confirmed you are 18 or older on ${istDate(me.ageConfirmedAt)}.` : 'Elite Spaces accounts are for people aged 18 and over.'}
            {' '}Hindi and Marathi screens are coming soon; we save your choice now.
          </p>
          <div><button className="btn" type="submit">Save profile</button></div>
        </form>

        <section className="card stack">
          <h2 className="card-title">Rules and privacy</h2>
          <div className="account-links">
            <Link href="/code-of-conduct">🤝 Code of Conduct</Link>
            <Link href="/privacy">🔒 Privacy policy</Link>
            <Link href="/talent-agreement">📝 Talent Agreement</Link>
            <Link href="/report">🛟 Report a problem</Link>
          </div>
        </section>

        <section className="card stack danger-card">
          <h2 className="card-title">Delete my account</h2>
          <p className="muted" style={{ margin: 0 }}>
            Permanently remove your account and personal data. You have 14 days to change your mind.
          </p>
          <div><Link href="/account/delete" className="btn btn-danger">Delete my account…</Link></div>
        </section>
      </div>
    </div>
  );
}
