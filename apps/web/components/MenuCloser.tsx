'use client';
// The header menus (☰ on phones and the account menu) are <details> elements. The header stays on screen
// when you move between pages, so they would stay open. This closes them when you pick a link, tap
// outside a menu, press Esc, or the page changes.
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const MENUS = 'details.menu-toggle[open], details.user-menu[open]';

function closeAll(except?: Element | null) {
  document.querySelectorAll<HTMLDetailsElement>(MENUS).forEach((d) => {
    if (d !== except) d.open = false;
  });
}

export function MenuCloser() {
  const path = usePathname();

  useEffect(() => closeAll(), [path]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const menu = target?.closest('details.menu-toggle, details.user-menu');
      // A link or button inside a menu: close it (the page change or sign-out follows).
      if (menu && target?.closest('a, button')) {
        closeAll();
        return;
      }
      // Anywhere else: close every menu except the one being opened.
      closeAll(menu);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return null;
}
