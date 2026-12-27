import type { NotificationPage } from '@/lib/api/notifications';

export type NotificationFilter = 'all' | 'unread';
export type NotificationChange = { type: 'read'; id: string } | { type: 'read-all' } | { type: 'remove-all' };

export function updateNotificationList(
  page: NotificationPage,
  filter: NotificationFilter,
  change: NotificationChange,
): NotificationPage {
  if (change.type === 'remove-all' || (change.type === 'read-all' && filter === 'unread')) {
    return { items: [], next: null };
  }
  // The cursor belongs to the server page, even if its last row is no longer visible.
  const matches = (id: string) => change.type === 'read-all' || change.id === id;
  const items = filter === 'unread'
    ? page.items.filter(item => !matches(item.id))
    : page.items.map(item => matches(item.id) ? { ...item, is_read: true } : item);
  return { items, next: page.next };
}
