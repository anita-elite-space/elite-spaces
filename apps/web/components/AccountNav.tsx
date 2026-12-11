'use client';
// Side menu of the "My account" area (tabs on phones). Highlights the page you are on.
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface AccountNavGroup {
  label: string;
  items: { href: string; label: string; icon: string; badge?: number }[];
}

export function AccountNav({ groups, name, sub }: { groups: AccountNavGroup[]; name: string; sub: string }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <aside className="account-nav" aria-label="My account">
      <div className="account-nav-me">
        <span className="avatar" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
        <div style={{ minWidth: 0 }}>
          <strong>{name}</strong>
          <span className="faint">{sub}</span>
        </div>
      </div>
      <nav>
        {groups.map((g) => (
          <div key={g.label} className="account-nav-group">
            <span className="account-nav-label">{g.label}</span>
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className={active(i.href) ? 'on' : undefined} aria-current={active(i.href) ? 'page' : undefined}>
                <span aria-hidden>{i.icon}</span> {i.label}
                {i.badge ? <span className="unread-dot">{i.badge}</span> : null}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
