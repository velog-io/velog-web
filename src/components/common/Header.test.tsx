import { describe, expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { V3CurrentUser } from '@/lib/graphql/v3';
import { AppProviders } from '@/providers/AppProviders';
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

async function renderHeader(initialUser: V3CurrentUser | null): Promise<string> {
  const rootRoute = createRootRoute({
    component: () => (
      <AppProviders initialViewer={initialUser}>
        <Header />
      </AppProviders>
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
