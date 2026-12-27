import { afterEach, describe, expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { V3CurrentUser } from '@/lib/graphql/v3';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { notificationCountOptions, noticeNotifications } from '@/features/notifications/notificationCount';
import { ViewerContext } from '@/lib/currentViewer';
import { Header } from './Header';

const loggedInUser: V3CurrentUser = {
  id: 'user-1',
  username: 'velogger',
  email: 'velogger@example.com',
  profile: {
    id: 'profile-1',
    thumbnail: null,
    display_name: '벨로거',
    short_bio: '',
    profile_links: null,
  },
  user_meta: null,
};

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

async function renderHeader(initialUser: V3CurrentUser | null, client = new QueryClient()): Promise<string> {
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <ViewerContext.Provider value={initialUser}>
          <Header />
        </ViewerContext.Provider>
      </QueryClientProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}

describe('Header auth visibility', () => {
  test('hides 새 글 작성 and the theme toggle, and keeps search and 로그인 when logged out', async () => {
    const html = await renderHeader(null);

    expect(html).not.toContain('새 글 작성');
    expect(html).not.toContain('href="/write"');
    expect(html).not.toContain('aria-label="알림"');
    expect(html).not.toContain('href="/notifications"');
    expect(html).toContain('로그인');
    expect(html).toContain('aria-label="검색"');
    expect(html).not.toContain('aria-label="테마 전환"');
  });

  test('renders 새 글 작성 and hides 로그인 and the theme toggle when logged in', async () => {
    const html = await renderHeader(loggedInUser);

    expect(html).toContain('새 글 작성');
    expect(html).toContain('href="/write"');
    expect(html).toContain('aria-label="알림"');
    expect(html).toContain('href="/notifications"');
    expect(html).not.toContain('로그인');
    expect(html).toContain('aria-label="검색"');
    expect(html).not.toContain('aria-label="테마 전환"');
    expect(html).toContain('alt="velogger"');
  });
});

test('opening notifications clears the current viewer badge immediately and ignores a stale count', async () => {
  const client = new QueryClient();
  const options = notificationCountOptions(loggedInUser.id);
  const other = notificationCountOptions('other').queryKey;
  client.setQueryData(other, 9);
  const requests: string[] = [];
  let finishNotice!: () => void;
  let finishCount!: () => void;
  globalThis.fetch = (async (url, init) => {
    requests.push(init?.method + ' ' + new URL(String(url)).pathname);
    if (init?.method === 'POST') {
      await new Promise<void>(resolve => { finishNotice = resolve; });
      return new Response(null, { status: 204 });
    }
    if (requests.length > 1) await new Promise<void>(resolve => { finishCount = resolve; });
    return Response.json({ count: 105 });
  }) as typeof fetch;

  await client.fetchQuery(options);
  expect(await renderHeader(loggedInUser, client)).toContain('99+');
  const stale = client.fetchQuery(options).catch(() => {});
  const noticed = noticeNotifications(client, loggedInUser.id);
  expect(client.getQueryData(options.queryKey)).toBe(0);
  expect(client.getQueryData(other)).toBe(9);
  finishCount();
  await stale;
  expect(await renderHeader(loggedInUser, client)).not.toContain('99+');
  finishNotice();
  await noticed;
  expect(client.getQueryData(options.queryKey)).toBe(0);
  expect(requests).toEqual([
    'GET /api/notifications/v3/not-noticed-count',
    'GET /api/notifications/v3/not-noticed-count',
    'POST /api/notifications/v3/noticed',
  ]);
});

test('the notification page fetches the badge only if marking noticed fails', async () => {
  const client = new QueryClient();
  const options = notificationCountOptions(loggedInUser.id, true);
  const methods: string[] = [];
  globalThis.fetch = (async (_url, init) => {
    methods.push(String(init?.method));
    return init?.method === 'POST' ? Response.json({}, { status: 503 }) : Response.json({ count: 3 });
  }) as typeof fetch;
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(() => {});
  try {
    await noticeNotifications(client, loggedInUser.id);
    expect(methods).toEqual(['POST', 'GET']);
    expect(observer.getCurrentResult().data).toBe(3);
    expect(notificationCountOptions().enabled).toBe(false);
  } finally {
    unsubscribe();
  }
});
