// Server-side helpers for the admin console. The API checks every permission again;
// these checks only decide what to show.
import { redirect } from 'next/navigation';
import type { AdminPermission } from '@elite/shared';
import { api, getMe } from './api';

export const PERMISSION_LABELS: Record<AdminPermission, { title: string; help: string }> = {
  'studios.manage': { title: 'Manage spaces', help: 'Add and edit spaces, publish and suspend them' },
  'studios.review': { title: 'Review spaces', help: 'Approve or reject spaces that owners submit' },
  'areas.manage': { title: 'Manage areas', help: 'Add, rename and switch off areas' },
  'owners.manage': { title: 'Manage owners', help: 'Add space owners by phone number' },
  'talent.manage': { title: 'Manage talent', help: 'Add talent profiles and handle “I’m interested” enquiries' },
  'talent.kyc': { title: 'View talent documents', help: 'Open ID documents and selfies, and approve ID checks (every view is logged)' },
  'safety.manage': { title: 'Safety team', help: 'Review reports, open investigations (suspends the accused) and decide outcomes; sees who reported' },
  'support.manage': { title: 'Customer care', help: 'Read and answer Help & support chats from customers, talent and owners' },
  'properties.verify': { title: 'BG team (background verification)', help: 'Check new spaces before final approval: owner ID and property documents, site visit and every space detail (read-only). Send back to the owner or forward for final approval. Every document view is recorded' },
  'payments.manage': { title: 'Bookings and refunds', help: 'Find any booking with the customer’s phone and payment, and cancel it with a refund' },
  'admins.manage': { title: 'Manage admins', help: 'Add admins and choose their permissions (super admin)' },
};

export interface MenuItem {
  href: string;
  label: string;
  /** Shown if the admin has any of these; empty = every admin. */
  anyOf: AdminPermission[];
}

export const ADMIN_MENU: MenuItem[] = [
  { href: '/admin', label: 'Dashboard', anyOf: [] },
  { href: '/admin/notifications', label: 'Notifications', anyOf: [] },
  { href: '/admin/studios', label: 'Spaces', anyOf: ['studios.manage', 'studios.review'] },
  { href: '/admin/review', label: 'Final approval', anyOf: ['studios.review'] },
  { href: '/admin/properties', label: 'BG verification', anyOf: ['properties.verify'] },
  { href: '/admin/areas', label: 'Areas', anyOf: ['areas.manage'] },
  { href: '/admin/owners', label: 'Owners', anyOf: ['owners.manage', 'studios.manage'] },
  { href: '/admin/bookings', label: 'Bookings', anyOf: ['payments.manage'] },
  { href: '/admin/disputes', label: 'Space reports', anyOf: ['payments.manage'] },
  { href: '/admin/damage', label: 'Damage claims', anyOf: ['payments.manage'] },
  { href: '/admin/payouts', label: 'Payouts', anyOf: ['payments.manage'] },
  { href: '/admin/reviews', label: 'Reviews', anyOf: ['studios.review', 'studios.manage'] },
  { href: '/admin/talent', label: 'Talent', anyOf: ['talent.manage'] },
  { href: '/admin/matches', label: 'Match requests', anyOf: ['talent.manage'] },
  { href: '/admin/gigs', label: 'Gigs', anyOf: ['talent.manage'] },
  { href: '/admin/enquiries', label: 'Enquiries', anyOf: ['talent.manage'] },
  { href: '/admin/safety', label: 'Safety', anyOf: ['safety.manage'] },
  { href: '/admin/support', label: 'Support chats', anyOf: ['support.manage'] },
  { href: '/admin/admins', label: 'Admins', anyOf: ['admins.manage'] },
  { href: '/admin/audit', label: 'Audit log', anyOf: ['admins.manage'] },
];

export const has = (perms: AdminPermission[], ...anyOf: AdminPermission[]) =>
  anyOf.length === 0 || anyOf.some((p) => perms.includes(p));

/** The signed-in admin and their permissions, or a redirect away. */
export async function getAdmin(next = '/admin') {
  const me = await getMe();
  if (!me) redirect(`/signin?next=${encodeURIComponent(next)}`);
  if (me.role !== 'admin') return { me, permissions: null };
  const { permissions } = await api<{ permissions: AdminPermission[] }>('/api/admin/me');
  return { me, permissions };
}

/** Use at the top of a page: sends admins without the permission back to the dashboard. */
export async function requirePagePermission(path: string, ...anyOf: AdminPermission[]) {
  const { permissions } = await getAdmin(path);
  if (!permissions || !has(permissions, ...anyOf)) redirect('/admin?error=' + encodeURIComponent('You do not have permission for that page'));
  return permissions;
}

/** Message passed back after a form action (?ok=... or ?error=...). */
export type Flash = { ok?: string; error?: string };
