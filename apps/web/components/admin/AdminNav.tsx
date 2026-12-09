'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function AdminNav({ items }: { items: { href: string; label: string; icon: string; badge?: number }[] }) {
  const path = usePathname();
  return (
    <nav className="admin-nav" aria-label="Admin menu">
      {items.map((item) => {
        const active = item.href === '/admin' ? path === '/admin' : path.startsWith(item.href);
        return (
          <Link key={item.href} href={item.href} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}>
            <span aria-hidden>{item.icon}</span> {item.label}
            {item.badge ? <span className="nav-badge" aria-label={`${item.badge} new`}>{item.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
