'use client';
// "Back to dashboard" on the first-level pages of the studio dashboard and admin console
// (e.g. /owner/calendar). Deeper pages have their own back buttons; the overview itself has none.
import { usePathname } from 'next/navigation';
import { BackButton } from './BackButton';

export function DashboardBack({ root }: { root: string }) {
  const path = usePathname();
  const rest = path.startsWith(`${root}/`) ? path.slice(root.length + 1).split('/').filter(Boolean) : [];
  if (rest.length !== 1) return null;
  return (
    <div className="dashboard-back">
      <BackButton href={root} label="Back to dashboard" />
    </div>
  );
}
