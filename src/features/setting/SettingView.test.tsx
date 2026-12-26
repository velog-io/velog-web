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

const socialUser: V3CurrentUser = {
  ...loggedInUser,
  id: 'user-social',
  profile: {
    ...loggedInUser.profile,
    profile_links: {
      email: 'writer@social.test',
      github: 'gh-writer',
      twitter: 'tw-writer',
      facebook: 'fb-writer',
      url: 'https://writer.example',
    },
  },
  user_meta: {
    id: 'meta-1',
    email_notification: true,
    email_promotion: false,
  },
};

const emptySocialUser: V3CurrentUser = {
  ...loggedInUser,
  id: 'user-empty-social',
  profile: {
    ...loggedInUser.profile,
    profile_links: {
      email: '',
      github: '',
      twitter: '',
      facebook: '',
      url: '',
    },
  },
};

function section(html: string, start: string, end: string): string {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from + start.length);
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return html.slice(from, to);
}

describe('SettingView', () => {
  test('offers image upload and removal below the profile photo', async () => {
    const html = await renderSetting(loggedInUser);
    const profile = section(html, '<section', '</section>');
    expect(profile).toContain('type="file"');
    expect(profile).toContain('accept="image/*"');
    expect(section(profile, '<img', '이미지 제거')).toContain('이미지 업로드');
  });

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

  test('renders email switches and populated social links', async () => {
    const html = await renderSetting(socialUser);
    const social = section(html, '소셜 정보', '이메일 주소');
    const values = [
      'writer@social.test',
      'gh-writer',
      'tw-writer',
      'fb-writer',
      'https://writer.example',
    ];
    let cursor = 0;

    for (const value of values) {
      const liStart = social.indexOf('<li', cursor);
      const liEnd = social.indexOf('</li>', liStart);
      expect(liStart).toBeGreaterThan(-1);
      const item = social.slice(liStart, liEnd);
      expect(item).toContain('<svg');
      expect(item.indexOf('<svg')).toBeLessThan(item.indexOf(value));
      expect(item).toContain(value);
      cursor = liEnd + 5;
    }

    expect(social).toContain('포스트 및 블로그에서 보여지는 프로필에 공개되는 소셜 정보입니다.');
    expect(social).toContain('수정');
    expect(social).not.toContain('정보 추가');

    const rules = section(html, '이메일 수신 설정', '>테마<');
    const switches = [...rules.matchAll(/<button\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => tag.includes('role="switch"'));
    expect(switches).toHaveLength(2);
    expect(switches[0]).toContain('aria-checked="true"');
    expect(switches[1]).toContain('aria-checked="false"');
    expect(html).not.toContain('type="checkbox"');
  });

  test('shows 정보 추가 when every profile link is empty', async () => {
    const html = await renderSetting(emptySocialUser);
    const social = section(html, '소셜 정보', '이메일 주소');

    expect(social).toContain('정보 추가');
    expect(social).not.toContain('>수정<');
    expect(social).not.toContain('<svg');
  });

  test('keeps the login message and omits the theme row when logged out', async () => {
    const html = await renderSetting(null);

    expect(html).toContain('로그인 후 설정을 변경할 수 있습니다.');
    expect(html).not.toContain('이미지 업로드');
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain('>테마<');
    expect(html).not.toContain('aria-label="라이트 테마"');
    expect(html).not.toContain('aria-label="다크 테마"');
    expect(html).not.toContain('aria-label="시스템 테마"');
  });
});
