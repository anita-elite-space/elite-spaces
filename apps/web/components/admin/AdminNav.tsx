'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Side menu of the admin console and the owner dashboard. `root` is the overview page (active only on itself). */
export function AdminNav({ items, root = '/admin', label = 'Admin menu' }: { items: { href: string; label: string; icon: string; badge?: number }[]; root?: string; label?: string }) {
  const path = usePathname();
  return (
    <nav className="admin-nav" aria-label={label}>
      {items.map((item) => {
        const active = item.href === root ? path === root : path.startsWith(item.href);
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
