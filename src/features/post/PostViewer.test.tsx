import { expect, test } from 'bun:test';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { PostHead } from './PostHead';
import { PostViewer } from './PostViewer';

async function markup(view: ReactElement) {
  const routeTree = createRootRoute({ component: () => view });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

const headProps = {
  post: DEMO_POST,
  headings: [],
  renderedAt: DEMO_POST.released_at,
  followed: false,
  onToggleFollow: () => {},
};

test('server markup keeps the like and share rail before guest and viewport are known', async () => {
  const head = await markup(<PostHead {...headProps} />);
  const viewer = await markup(
    <PostViewer enableAds post={DEMO_POST} html="" headings={[]} renderedAt={DEMO_POST.released_at} />,
  );
  for (const html of [head, viewer]) {
    expect(html).toContain('aria-label="좋아요"');
    expect(html).toContain('aria-label="링크 복사"');
  }
});

test('hiding the rail for the sidebar ad leaves the mobile like button', async () => {
  const html = await markup(<PostHead {...headProps} hideLikeShare />);
  expect(html).not.toContain('aria-label="링크 복사"');
  expect(html).toContain(`aria-label="좋아요 ${DEMO_POST.likes}"`);
});
