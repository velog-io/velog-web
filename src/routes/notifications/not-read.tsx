import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { NotificationsView } from '@/features/notifications/NotificationsView';
import { getNotifications } from '@/lib/graphql/v3';

const fetchUnreadNotificationsSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const items = await getNotifications({ is_read: false }, cookie);
    return { items };
  } catch {
    return { items: [] };
  }
});

export const Route = createFileRoute('/notifications/not-read')({
  loader: () => fetchUnreadNotificationsSSR(),
  head: () => noIndexHead('읽지 않은 알림 - velog'),
  component: NotificationsUnreadRoute,
});

function NotificationsUnreadRoute() {
  const { items } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <NotificationsView filter="unread" initialItems={items} />
    </div>
  );
}
