import { afterEach, expect, test } from 'bun:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { renderToString } from 'react-dom/server';
import { AppProviders } from '@/providers/AppProviders';
import { getNotifications, type NotificationItem } from '@/lib/api/notifications';
import { updateNotificationList, type NotificationFilter } from './notificationList';
import { NotificationsView } from './NotificationsView';

const base = {
  actor_id: 'actor',
  action_id: 'target',
  is_read: false,
  created_at: '2026-12-20T00:00:00Z',
};
const actor = { actor_display_name: '봄', actor_username: 'spring', actor_thumbnail: '/spring.png' };
const post = { ...actor, post_writer_username: 'writer', post_url_slug: 'hello' };

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

async function renderNotifications(items: NotificationItem[], next: string | null = null, filter: NotificationFilter = 'all') {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <AppProviders initialViewer={null}>
          <NotificationsView filter={filter} firstPage={{ items, next }} />
        </AppProviders>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/notifications'] }),
  });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}

test('renders flat v3 actions with the actor, notification details and destination', async () => {
  const html = await renderNotifications([
    { ...base, id: '1', type: 'comment', action: { ...post, post_title: '첫 글', comment_text: '감사합니다' } },
    { ...base, id: '2', type: 'commentReply', action: { ...post, reply_comment_text: '도움이 됐어요' } },
    { ...base, id: '3', type: 'postLike', action: { ...post, post_title: '두 번째 글' } },
    { ...base, id: '4', type: 'follow', action: { ...actor, actor_display_name: '' } },
  ]);

  expect(html).toContain('봄님이 &quot;첫 글&quot;에 댓글을 남겼습니다.');
  expect(html).toContain('감사합니다');
  expect(html).toContain('봄님이 답글을 남겼습니다.');
  expect(html).toContain('도움이 됐어요');
  expect(html).toContain('봄님이 &quot;두 번째 글&quot;을 좋아합니다.');
  expect(html).toContain('spring님이 회원님을 팔로우했습니다.');
  expect(html.match(/src="\/spring.png"/g)).toHaveLength(4);
  expect(html.match(/href="\/@writer\/hello"/g)).toHaveLength(3);
  expect(html).toContain('href="/@spring/posts"');
});

test('keeps the generic message when action data is missing', async () => {
  const html = await renderNotifications([{ ...base, id: '1', type: 'comment', action: null }]);
  expect(html).toContain('새로운 알림이 도착했습니다.');
});

const pageItems = Array.from({ length: 20 }, (_, i): NotificationItem => ({
  ...base, id: String(i + 1), type: 'follow', action: actor,
}));

test('continues from the raw unread page boundary after reading the last row and stops on a short page', async () => {
  const requests: string[] = [];
  globalThis.fetch = (async (url, init) => {
    requests.push(String(url));
    expect(init?.method).toBe('GET');
    if (requests.length === 1) {
      expect(new Headers(init?.headers).get('Cookie')).toBe('access_token=test');
      return Response.json(pageItems);
    }
    return Response.json([{ ...pageItems[0], id: '21' }]);
  }) as typeof fetch;

  const first = await getNotifications({ cookieHeader: 'access_token=test', isRead: false });
  expect(first.next).toBe('20');
  const updated = updateNotificationList(first, 'unread', { type: 'read', id: '20' });
  expect(updated.items).toEqual(pageItems.slice(0, 19));
  expect(await renderNotifications(updated.items, updated.next, 'unread')).toContain('더 보기');

  const second = await getNotifications({ cursor: updated.next, isRead: false });
  expect(requests).toEqual([
    'https://v3.velog.io/api/notifications/v3?limit=20&is_read=false',
    'https://v3.velog.io/api/notifications/v3?limit=20&cursor=20&is_read=false',
  ]);
  expect(second.next).toBeNull();
  const html = await renderNotifications([...updated.items, ...second.items], second.next, 'unread');
  expect(html.match(/팔로우했습니다/g)).toHaveLength(20);
  expect(html).not.toContain('더 보기');
});

test('the all tab omits is_read and an empty page after a full page ends pagination', async () => {
  globalThis.fetch = (async (url) => {
    expect(String(url)).toBe('https://v3.velog.io/api/notifications/v3?limit=20');
    return Response.json(pageItems);
  }) as typeof fetch;
  const first = await getNotifications();
  expect(await renderNotifications(first.items, first.next)).toContain('더 보기');
  globalThis.fetch = (async (url) => {
    expect(String(url)).toBe('https://v3.velog.io/api/notifications/v3?limit=20&cursor=20');
    return Response.json([]);
  }) as typeof fetch;
  expect(await getNotifications({ cursor: first.next })).toEqual({ items: [], next: null });
});

test('bulk changes cover all loaded pages and retain a cursor only for read-all on the all tab', async () => {
  const items = [...pageItems, ...pageItems.map(item => ({ ...item, id: 'next-' + item.id }))];
  const list = { items, next: 'next-20' };
  const read = updateNotificationList(list, 'all', { type: 'read', id: 'next-1' });
  expect(read.items.filter(item => item.is_read).map(item => item.id)).toEqual(['next-1']);
  const allRead = updateNotificationList(read, 'all', { type: 'read-all' });
  expect(allRead.items).toEqual(items.map(item => ({ ...item, is_read: true })));
  expect(allRead.next).toBe(list.next);

  const empty = { items: [], next: null };
  expect(updateNotificationList(list, 'unread', { type: 'read-all' })).toEqual(empty);
  expect(updateNotificationList(list, 'unread', { type: 'remove-all' })).toEqual(empty);
  expect(updateNotificationList(allRead, 'all', { type: 'remove-all' })).toEqual(empty);
  const html = await renderNotifications([], null, 'unread');
  expect(html).toContain('읽지 않은 알림이 없습니다.');
  expect(html).not.toContain('더 보기');
});
