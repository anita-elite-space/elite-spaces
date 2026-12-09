import Link from 'next/link';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link href="/" className={`brand ${className}`}>
      <span className="logo-mark" aria-hidden>E</span>
      Elite <span>Spaces</span>
    </Link>
  );
}
