import type { Flash as FlashMessage } from '@/lib/admin';

/** Shows the ?ok= / ?error= message left by an admin form action. */
export function Flash({ ok, error }: FlashMessage) {
  if (error) return <div className="alert alert-bad" role="alert">{error}</div>;
  if (ok) return <div className="alert alert-ok" role="status">{ok}</div>;
  return null;
}
