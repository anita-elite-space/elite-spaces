// The bell: my unread count, and my notifications (opening the list marks them read).
import type { AppNotification } from '@elite/shared';
import { api } from './api';

export async function unreadNotifications(): Promise<number> {
  return (await api<{ unread: number }>('/api/notifications/unread').catch(() => null))?.unread ?? 0;
}

/** Loads my notifications, then marks them all read (they still show which ones were new this time). */
export async function openNotifications(): Promise<AppNotification[]> {
  const { items } = await api<{ items: AppNotification[] }>('/api/notifications');
  if (items.some((n) => !n.read)) await api('/api/notifications/read', { method: 'POST' }).catch(() => null);
  return items;
}
