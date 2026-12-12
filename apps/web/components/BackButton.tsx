// A real "back" button (bordered, with an arrow) instead of a plain text link.
import Link from 'next/link';
import { Icon } from './Icon';

export function BackButton({ href, label, home = false, light = false }: { href: string; label: string; home?: boolean; light?: boolean }) {
  return (
    <Link href={href} className={`btn btn-back btn-small${light ? ' btn-back-light' : ''}`}>
      <Icon name={home ? 'home' : 'back'} size={16} />
      {label}
    </Link>
  );
}
