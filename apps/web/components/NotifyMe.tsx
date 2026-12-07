'use client';
import { useState } from 'react';

/** Placeholder for features outside Release 1. Nothing is collected yet. */
export function NotifyMe({ title, text }: { title: string; text: string }) {
  const [clicked, setClicked] = useState(false);
  return (
    <div className="card stack">
      <span className="badge" style={{ alignSelf: 'flex-start' }}>
        Coming soon
      </span>
      <h3 style={{ margin: 0 }}>{title}</h3>
      <p className="muted" style={{ margin: 0 }}>
        {text}
      </p>
      <button className="btn btn-ghost btn-small" style={{ alignSelf: 'flex-start' }} onClick={() => setClicked(true)} disabled={clicked}>
        {clicked ? 'Thanks! We will announce it in the app' : 'Notify me'}
      </button>
    </div>
  );
}
