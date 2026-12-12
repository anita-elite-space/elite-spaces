import Link from 'next/link';
import { BackButton } from '@/components/BackButton';

export default function NotFound() {
  return (
    <div className="container section stack" style={{ alignItems: 'flex-start' }}>
      <h1>Page not found</h1>
      <p className="muted">This page does not exist or is no longer available.</p>
      <div className="row">
        <BackButton href="/" label="Back to home" home />
        <Link href="/spaces" className="btn">Explore spaces</Link>
      </div>
    </div>
  );
}
