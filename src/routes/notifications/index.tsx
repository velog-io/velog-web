import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { NotificationsView } from '@/features/notifications/NotificationsView';
import { getNotifications } from '@/lib/api/notifications';

const fetchAllNotificationsSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookieHeader = getRequestHeader('cookie') ?? undefined;
  try {
    return await getNotifications({ cookieHeader });
  } catch {
    return { items: [], next: null };
  }
});

export const Route = createFileRoute('/notifications/')({
  gcTime: 0,
  preloadStaleTime: 0,
  loader: () => fetchAllNotificationsSSR(),
  head: () => noIndexHead('알림 - velog'),
  component: NotificationsRoute,
});

function NotificationsRoute() {
  const firstPage = Route.useLoaderData();
  const updatedAt = Route.useMatch({ select: match => match.updatedAt });
  return (
    <div>
      <Header notificationsOpen />
      <NotificationsView key={updatedAt} filter="all" firstPage={firstPage} />
    </div>
  );
}
