import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ACCOUNT_DELETION_GRACE_DAYS } from '@elite/shared';
import { getMe } from '@/lib/api';
import { deleteAccountAction } from '@/lib/actions';
import { BackButton } from '@/components/BackButton';

export const metadata: Metadata = { title: 'Delete my account', robots: { index: false } };

export default async function DeleteAccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/signin?next=/account/delete');
  const { error } = await searchParams;

  return (
    <div className="container section stack" style={{ gap: 20, maxWidth: 720 }}>
      <BackButton href="/account" label="Back to profile and settings" />
      <div className="page-head">
        <div>
          <h1 className="page-title">Delete my account</h1>
          <p className="page-sub">You have 14 days to change your mind: just sign in again.</p>
        </div>
      </div>
      {error && <div className="alert alert-bad" role="alert">{error}</div>}

      {me.role === 'admin' ? (
        <div className="card stack">
          <p style={{ margin: 0 }}>
            Admin accounts can’t be deleted here. Ask another admin to remove your admin access first; then you can delete the account.
          </p>
        </div>
      ) : (
        <>
          <div className="card stack">
            <h2 style={{ margin: 0 }}>What happens</h2>
            <ul className="delete-list">
              <li>You are <strong>signed out everywhere</strong> straight away.</li>
              <li>Your talent profile and any spaces you own are <strong>hidden</strong> straight away.</li>
              <li>After <strong>{ACCOUNT_DELETION_GRACE_DAYS} days</strong> we permanently delete your name, email, mobile number, talent profile and
                every file you uploaded (ID, selfie, audition, photos and videos).</li>
              <li>↩️ Changed your mind? <strong>Just sign in again within {ACCOUNT_DELETION_GRACE_DAYS} days</strong> and everything comes back.</li>
              <li>We keep past booking and payment records without your name or number, because the law requires them.</li>
            </ul>
            <p className="faint" style={{ margin: 0 }}>Upcoming bookings must be cancelled before you can delete your account.</p>
          </div>

          <form action={deleteAccountAction} className="card stack danger-card">
            <label htmlFor="confirm">Type <strong>DELETE</strong> to confirm</label>
            <input id="confirm" name="confirm" required autoComplete="off" pattern="DELETE" title="Type DELETE in capital letters" placeholder="DELETE" style={{ maxWidth: 260 }} />
            <div className="row">
              <button className="btn btn-danger" type="submit">Delete my account</button>
              <Link href="/account" className="btn btn-ghost">Keep my account</Link>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
