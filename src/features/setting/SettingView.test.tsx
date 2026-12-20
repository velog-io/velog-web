import { describe, expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { V3CurrentUser } from '@/lib/graphql/v3';
import { AppProviders } from '@/providers/AppProviders';
import { SettingView } from './SettingView';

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

async function renderSetting(initialUser: V3CurrentUser | null): Promise<string> {
  const rootRoute = createRootRoute({
    component: () => (
      <AppProviders>
        <SettingView initialUser={initialUser} initialVelogTitle="velogger.log" />
      </AppProviders>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/setting'] }),
  });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}

describe('SettingView theme row', () => {
  test('renders the 테마 row and three theme buttons for a logged-in user', async () => {
    const html = await renderSetting(loggedInUser);

    const rules = html.indexOf('이메일 수신 설정');
    const themeLabel = html.indexOf('>테마<');
    const light = html.indexOf('aria-label="라이트 테마"');
    const dark = html.indexOf('aria-label="다크 테마"');
    const system = html.indexOf('aria-label="시스템 테마"');
    const unregister = html.indexOf('회원 탈퇴');

    expect(rules).toBeGreaterThan(-1);
    expect(themeLabel).toBeGreaterThan(rules);
    expect(light).toBeGreaterThan(themeLabel);
    expect(dark).toBeGreaterThan(light);
    expect(system).toBeGreaterThan(dark);
    expect(unregister).toBeGreaterThan(system);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="테마"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('type="button"');
  });

  test('keeps the login message and omits the theme row when logged out', async () => {
    const html = await renderSetting(null);

    expect(html).toContain('로그인 후 설정을 변경할 수 있습니다.');
    expect(html).not.toContain('>테마<');
    expect(html).not.toContain('aria-label="라이트 테마"');
    expect(html).not.toContain('aria-label="다크 테마"');
    expect(html).not.toContain('aria-label="시스템 테마"');
  });
});
