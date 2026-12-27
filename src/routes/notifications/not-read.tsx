import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { NotificationsView } from '@/features/notifications/NotificationsView';
import { getNotifications } from '@/lib/api/notifications';

const fetchUnreadNotificationsSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookieHeader = getRequestHeader('cookie') ?? undefined;
  try {
    return await getNotifications({ cookieHeader, isRead: false });
  } catch {
    return { items: [], next: null };
  }
});

export const Route = createFileRoute('/notifications/not-read')({
  gcTime: 0,
  preloadStaleTime: 0,
  loader: () => fetchUnreadNotificationsSSR(),
  head: () => noIndexHead('읽지 않은 알림 - velog'),
  component: NotificationsUnreadRoute,
});

function NotificationsUnreadRoute() {
  const firstPage = Route.useLoaderData();
  const updatedAt = Route.useMatch({ select: match => match.updatedAt });
  return (
    <div>
      <Header notificationsOpen />
      <NotificationsView key={updatedAt} filter="unread" firstPage={firstPage} />
    </div>
  );
}
