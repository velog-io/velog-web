import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { NotificationsView } from '@/features/notifications/NotificationsView';
import { getNotifications } from '@/lib/graphql/v3';

const fetchAllNotificationsSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const items = await getNotifications({}, cookie);
    return { items };
  } catch {
    return { items: [] };
  }
});

export const Route = createFileRoute('/notifications/')({
  loader: () => fetchAllNotificationsSSR(),
  head: () => noIndexHead('알림 - velog'),
  component: NotificationsRoute,
});

function NotificationsRoute() {
  const { items } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <NotificationsView filter="all" initialItems={items} />
    </div>
  );
}
