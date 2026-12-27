import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { getNotNoticedNotificationCount, markNotificationsNoticed } from '@/lib/api/notifications';

export function notificationCountOptions(viewerId?: string, notificationsOpen = false) {
  return queryOptions({
    queryKey: ['not-noticed-count', viewerId],
    queryFn: ({ signal }) => getNotNoticedNotificationCount(signal),
    enabled: Boolean(viewerId),
    // NotificationsView clears the count on entry and refetches only if that fails.
    initialData: 0,
    refetchOnMount: !notificationsOpen,
    staleTime: 0,
    retry: false,
  });
}

export function clearNotificationCount(client: QueryClient, viewerId: string) {
  const { queryKey } = notificationCountOptions(viewerId);
  // A count fetched before the POST must not restore the previous badge.
  void client.cancelQueries({ queryKey });
  client.setQueryData(queryKey, 0);
}

export async function noticeNotifications(client: QueryClient, viewerId: string) {
  clearNotificationCount(client, viewerId);
  try {
    await markNotificationsNoticed();
    // The viewer might already have navigated to another page with a fresh header.
    clearNotificationCount(client, viewerId);
  } catch {
    await client.invalidateQueries({ queryKey: notificationCountOptions(viewerId).queryKey });
  }
}
