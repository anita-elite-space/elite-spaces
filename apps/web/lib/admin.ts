// Server-side helpers for the admin console. The API checks every permission again;
// these checks only decide what to show.
import { redirect } from 'next/navigation';
import type { AdminPermission } from '@elite/shared';
import { api, getMe } from './api';

/** One permission per admin screen, with a short help text (Role management). */
export const PERMISSION_LABELS: Record<AdminPermission, { title: string; help: string }> = {
  'studios.manage': { title: 'Spaces', help: 'Add and edit spaces, customer prices, suspend and close them' },
  'studios.review': { title: 'Final approval', help: 'Approve and publish spaces the BG team has checked, or send them back' },
  'properties.verify': { title: 'BG verification', help: 'Background verification: owner ID and property documents, site visit and every space detail (read-only). Every document view is recorded' },
  'areas.manage': { title: 'Areas', help: 'Add, rename and switch off areas' },
  'owners.manage': { title: 'Owners', help: 'Add space owners by phone number' },
  'bookings.manage': { title: 'Bookings', help: 'Find any booking with the customer’s phone and payment, and cancel it with a refund' },
  'disputes.manage': { title: 'Space reports', help: '“Space not ready” reports from customers: decide refunds' },
  'damage.manage': { title: 'Damage claims', help: 'Owners’ damage claims: screen, forward to the customer and decide' },
  'payouts.manage': { title: 'Payouts', help: 'Weekly owner payouts, CSV export and closing statements' },
  'reviews.manage': { title: 'Reviews', help: 'Hide or show customer reviews' },
  'talent.manage': { title: 'Talent', help: 'Talent profiles, portfolio, auditions and badges' },
  'talent.kyc': { title: 'Talent documents', help: 'Open talent ID documents and selfies, and approve ID checks (every view is logged)' },
  'matches.manage': { title: 'Match requests', help: 'Get Matched requests and shortlists' },
  'gigs.manage': { title: 'Gigs', help: 'Open gigs board: create gigs and select applicants' },
  'enquiries.manage': { title: 'Enquiries', help: '“I’m interested” enquiries for talent' },
  'safety.manage': { title: 'Safety', help: 'Safety reports and investigations (suspends the accused); sees who reported' },
  'support.manage': { title: 'Support chats', help: 'Read and answer Help & support chats, and see FAQ insights' },
  'admins.manage': { title: 'Role management', help: 'Add staff, assign roles and screens, and create roles (super admin)' },
  'audit.view': { title: 'Audit log', help: 'Read and export the audit log of every important change' },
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
  { href: '/admin/bookings', label: 'Bookings', anyOf: ['bookings.manage'] },
  { href: '/admin/disputes', label: 'Space reports', anyOf: ['disputes.manage'] },
  { href: '/admin/damage', label: 'Damage claims', anyOf: ['damage.manage'] },
  { href: '/admin/payouts', label: 'Payouts', anyOf: ['payouts.manage'] },
  { href: '/admin/reviews', label: 'Reviews', anyOf: ['reviews.manage'] },
  { href: '/admin/talent', label: 'Talent', anyOf: ['talent.manage'] },
  { href: '/admin/matches', label: 'Match requests', anyOf: ['matches.manage'] },
  { href: '/admin/gigs', label: 'Gigs', anyOf: ['gigs.manage'] },
  { href: '/admin/enquiries', label: 'Enquiries', anyOf: ['enquiries.manage'] },
  { href: '/admin/safety', label: 'Safety', anyOf: ['safety.manage'] },
  { href: '/admin/support', label: 'Support chats', anyOf: ['support.manage'] },
  { href: '/admin/faq', label: 'FAQ insights', anyOf: ['support.manage'] },
  { href: '/admin/admins', label: 'Role management', anyOf: ['admins.manage'] },
  { href: '/admin/audit', label: 'Audit log', anyOf: ['audit.view'] },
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
