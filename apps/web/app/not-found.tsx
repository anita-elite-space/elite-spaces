import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container section stack" style={{ alignItems: 'flex-start' }}>
      <h1>Page not found</h1>
      <p className="muted">This page does not exist or is no longer available.</p>
      <Link href="/spaces" className="btn">
        Explore studios
      </Link>
    </div>
  );
}
