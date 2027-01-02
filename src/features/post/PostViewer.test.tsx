import { expect, test } from 'bun:test';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { AppProviders } from '@/providers/AppProviders';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { renderInitialComments } from '@/lib/markdown/renderCommentMarkdown';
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

const olderPostRender = '2026-01-01T00:00:00Z';

test('SSR renders comment Markdown while keeping deleted text and raw HTML out of the page', async () => {
  const comments = [
    { ...DEMO_POST.comments[0], text: 'hidden comment', deleted: true },
    { ...DEMO_POST.comments[1], text: '# 요약\n\n![그림](/diagram.png) <b>예시</b>' },
  ];
  const html = await markup(
    <PostViewer
      post={{ ...DEMO_POST, comments }}
      commentHtml={renderInitialComments(comments)}
      html=""
      headings={[]}
      renderedAt={olderPostRender}
    />,
  );
  expect(html).toContain('삭제된 댓글입니다.');
  expect(html).not.toContain('hidden comment');
  expect(html).toContain('<p><strong>요약</strong></p>');
  expect(html).toContain('<a href="/diagram.png" rel="ugc nofollow">그림</a>');
  expect(html).toContain('&lt;b&gt;예시&lt;/b&gt;');
  expect(html).not.toContain('src="/diagram.png"');
});

test('SSR keeps the buttons on recent posts and when ads are disabled', async () => {
  const recent = await markup(
    <PostViewer enableAds post={DEMO_POST} html="" headings={[]} renderedAt={DEMO_POST.released_at} />,
  );
  const noAds = await markup(
    <PostViewer post={DEMO_POST} html="" headings={[]} renderedAt={olderPostRender} />,
  );
  for (const html of [recent, noAds]) {
    expect(html).toContain('aria-label="좋아요"');
    expect(html).toContain('aria-label="링크 복사"');
  }
});

test('SSR defers the desktop buttons and sidebar ad on eligible posts', async () => {
  const html = await markup(
    <PostViewer enableAds post={DEMO_POST} html="" headings={[]} renderedAt={olderPostRender} />,
  );
  expect(html).not.toContain('aria-label="좋아요"');
  expect(html).not.toContain('aria-label="링크 복사"');
  expect(html).not.toContain('sidebar_LHS');
  expect(html).toContain(`aria-label="좋아요 ${DEMO_POST.likes}"`);
});

test('hiding the rail for the sidebar ad leaves the mobile like button', async () => {
  const html = await markup(<PostHead {...headProps} hideLikeShare />);
  expect(html).not.toContain('aria-label="링크 복사"');
  expect(html).toContain(`aria-label="좋아요 ${DEMO_POST.likes}"`);
});

test('only the author gets post controls in place of follow', async () => {
  const own = await markup(<PostHead {...headProps} isAuthor />);
  expect(own).toContain(`href="/write?id=${DEMO_POST.id}"`);
  expect(own).toContain('>삭제</button>');
  const statsLink = `href="/stats?postId=${DEMO_POST.id}"`;
  expect(own.indexOf(statsLink)).toBeGreaterThan(own.indexOf('>삭제</button>'));
  expect(own).not.toContain('팔로우');
  const reader = await markup(<PostHead {...headProps} />);
  expect(reader).toContain('팔로우');
  expect(reader).not.toContain('>삭제</button>');
  expect(reader).not.toContain('/write?id=');
  expect(reader).not.toContain('/stats');
});

test('a pending viewer sees neither follow nor author controls during SSR', async () => {
  const post = { ...DEMO_POST, id: 'published' };
  const html = await markup(<PostViewer post={post} html="" headings={[]} renderedAt={olderPostRender} />);
  expect(html).not.toContain('팔로우');
  expect(html).not.toContain('/write?id=');
  expect(html).toContain('aria-label="공유하기"');
});

test('SSR uses one viewer for both follow buttons, author controls and the ad rail', async () => {
  const post = { ...DEMO_POST, id: 'published' };
  const view = <PostViewer enableAds post={post} html="" headings={[]} renderedAt={olderPostRender} />;
  const owner = await markup(<AppProviders initialViewer={post.user}>{view}</AppProviders>);
  expect(owner).toContain('/write?id=published');
  expect(owner).not.toContain('팔로우');
  expect(owner).toContain('aria-label="링크 복사"');
  const reader = await markup(<AppProviders initialViewer={{ ...post.user, id: 'other' }}>{view}</AppProviders>);
  expect(reader).not.toContain('/write?id=');
  expect(reader.match(/>팔로우<\/button>/g)).toHaveLength(2);
  const guest = await markup(<AppProviders initialViewer={null}>{view}</AppProviders>);
  expect(guest).not.toContain('/write?id=');
  expect(guest).not.toContain('aria-label="링크 복사"');
});

test('PostHead rewrites the cover only after checking the original body for duplicates', async () => {
  const thumbnail = 'https://images.velog.io/cover.png';
  const post = { ...DEMO_POST, thumbnail };
  const html = await markup(<PostHead {...headProps} post={post} />);
  expect(html).toContain('src="https://velog.velcdn.com/cover.png"');
  const embedded = await markup(<PostHead {...headProps} post={{ ...post, body: `![](${thumbnail})` }} />);
  expect(embedded).not.toContain('cover.png');
});
