import { expect, test } from 'bun:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { renderToString } from 'react-dom/server';
import type { NotificationItem } from '@/lib/graphql/v3';
import { NotificationsView } from './NotificationsView';

const base = {
  actor_id: 'actor',
  action_id: 'target',
  is_read: false,
  created_at: '2026-12-20T00:00:00Z',
};
const actor = { actor_display_name: '봄', actor_username: 'spring', actor_thumbnail: '/spring.png' };
const post = { ...actor, post_writer_username: 'writer', post_url_slug: 'hello' };

async function renderNotifications(items: NotificationItem[]) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <NotificationsView filter="all" initialItems={items} />,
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
