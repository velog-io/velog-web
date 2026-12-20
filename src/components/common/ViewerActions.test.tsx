import { expect, test } from 'bun:test';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import { ViewerContext, type Viewer } from '@/lib/currentViewer';
import { DEMO_POST } from '@/lib/graphql/demoPost';

async function render(viewer: Viewer | null | undefined, view: ReactElement) {
  const routeTree = createRootRoute({
    component: () => <ViewerContext.Provider value={viewer}>{view}</ViewerContext.Provider>,
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

test('only a signed-in viewer gets the feed tab and an empty feed never prompts login', async () => {
  const home = <HomeFeedView mode="trending" initialPosts={[]} />;
  for (const guest of [null, undefined]) {
    expect(await render(guest, home)).not.toContain('href="/feed"');
  }
  expect(await render(DEMO_POST.user, home)).toContain('href="/feed"');
  const empty = await render(DEMO_POST.user, <HomeFeedView mode="feed" initialPosts={[]} />);
  expect(empty).toContain('팔로우한 작가의 포스트가 없습니다.');
  expect(empty).not.toContain('로그인');
});

test('profile follow controls wait for identity and exclude the profile owner', async () => {
  const user = { ...DEMO_POST.user, followers_count: 3, followings_count: 1, is_followed: true };
  const profile = <UserProfileHeader username={user.username} userInfo={user} />;
  for (const viewer of [undefined, user]) {
    const html = await render(viewer, profile);
    expect(html).not.toContain('<button');
    expect(html).toContain('>3</b>팔로워');
  }
  expect(await render({ ...user, id: 'reader' }, profile)).toContain('>팔로잉</button>');
});
