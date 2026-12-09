import Link from 'next/link';
import { CONDUCT_VERSION } from '@elite/shared';
import { acceptConductAction } from '@/lib/actions';

/**
 * Shown instead of a form until the signed-in person accepts the Code of Conduct (rules section 21).
 * After accepting, they return to `returnTo` and see the form.
 */
export function ConductGate({ returnTo, error }: { returnTo: string; error?: string }) {
  return (
    <form action={acceptConductAction} className="conduct-gate stack">
      <input type="hidden" name="version" value={CONDUCT_VERSION} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <strong>🤝 One quick step first</strong>
      <p className="muted" style={{ margin: 0 }}>
        Everyone on Elite Spaces agrees to keep events safe and respectful. Please read and accept our Code of Conduct.
      </p>
      {error && <div className="alert alert-bad">{error}</div>}
      <label className="check">
        <input type="checkbox" name="accept" required />
        <span>
          I have read and accept the <Link href="/code-of-conduct" target="_blank">Code of Conduct</Link>.
        </span>
      </label>
      <div><button className="btn" type="submit">Accept and continue</button></div>
    </form>
  );
}
