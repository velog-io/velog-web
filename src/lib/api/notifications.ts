import { apiFetch, apiNoContent } from './rest';

const notificationsPath = '/api/notifications/v3';
const pageSize = 20;

export type NotificationAction = {
  actor_display_name?: string;
  actor_thumbnail?: string | null;
  actor_username?: string;
  post_title?: string;
  post_url_slug?: string;
  post_writer_username?: string;
  comment_text?: string;
  reply_comment_text?: string;
};

export type NotificationItem = {
  id: string;
  type: 'comment' | 'commentReply' | 'postLike' | 'follow';
  action: NotificationAction | null;
  actor_id?: string | null;
  action_id?: string | null;
  is_read: boolean;
  created_at: string;
};

export type NotificationPage = { items: NotificationItem[]; next: string | null };

export async function getNotifications({
  cursor, isRead, cookieHeader, signal,
}: {
  cursor?: string | null;
  isRead?: boolean;
  cookieHeader?: string;
  signal?: AbortSignal;
} = {}): Promise<NotificationPage> {
  const params = new URLSearchParams({ limit: String(pageSize) });
  if (cursor) params.set('cursor', cursor);
  if (isRead !== undefined) params.set('is_read', String(isRead));
  const items = await apiFetch<NotificationItem[]>(`${notificationsPath}?${params}`, { cookieHeader, signal });
  if (!Array.isArray(items)) throw new Error('알림을 불러오지 못했습니다.');

  const next = items.length === pageSize ? items.at(-1)?.id : null;
  return { items, next: next && next !== cursor ? next : null };
}

export async function getNotNoticedNotificationCount(signal?: AbortSignal) {
  const { count } = await apiFetch<{ count: number }>(`${notificationsPath}/not-noticed-count`, { signal });
  return count;
}

export function markNotificationsNoticed() {
  return apiNoContent(`${notificationsPath}/noticed`, { method: 'POST' });
}

export function readNotifications(notificationIds: string[]) {
  return apiNoContent(`${notificationsPath}/read`, {
    method: 'POST',
    body: { notification_ids: notificationIds },
  });
}

export function readAllNotifications() {
  return apiNoContent(`${notificationsPath}/read-all`, { method: 'POST' });
}

export function removeAllNotifications() {
  return apiNoContent(notificationsPath, { method: 'DELETE' });
}
