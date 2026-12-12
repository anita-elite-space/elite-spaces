import Link from 'next/link';
import { LogoMark } from '@/components/LogoMark';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link href="/" className={`brand ${className}`}>
      <LogoMark />
      Elite <span>Spaces</span>
    </Link>
  );
}
