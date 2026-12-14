'use client';

import { useEffect, useState } from 'react';
import type { Flash as FlashMessage } from '@/lib/admin';

/**
 * Shows the ?ok= / ?error= message left by a form action.
 * When the page came back to a section (#details, #hours…), it scrolls there and shows the message as a small
 * notice at the bottom of the screen, so you stay where you were and still see it. Success notices fade after a while.
 */
export function Flash({ ok, error }: FlashMessage) {
  const [floating, setFloating] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(false);
    const id = decodeURIComponent(window.location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target || (!ok && !error)) {
      setFloating(false);
      return;
    }
    setFloating(true);
    // After the page is drawn, go back to the section that was saved.
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    if (ok && !error) {
      const t = setTimeout(() => setHidden(true), 6000);
      return () => clearTimeout(t);
    }
  }, [ok, error]);

  if ((!ok && !error) || hidden) return null;
  const cls = error ? 'alert alert-bad' : 'alert alert-ok';
  return (
    <div className={floating ? `${cls} flash-float` : cls} role={error ? 'alert' : 'status'}>
      <span>{error ?? ok}</span>
      {floating && (
        <button type="button" className="flash-close" aria-label="Close" onClick={() => setHidden(true)}>
          Close
        </button>
      )}
    </div>
  );
}
