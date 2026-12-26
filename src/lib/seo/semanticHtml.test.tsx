import { describe, expect, test } from 'bun:test';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { DisplayDate } from '@/components/common/DisplayDate';
import { FlatPostCard } from '@/components/common/FlatPostCard';
import { PostCard } from '@/components/common/PostCard';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { VelogPostsView } from '@/features/velog/VelogPostsView';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { PostViewer } from '@/features/post/PostViewer';
import { PostComments } from '@/features/post/PostComments';
import { SeriesDetailView } from '@/features/series/SeriesDetailView';
import { TagDetailView } from '@/features/tags/TagDetailView';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import { VelogAboutView } from '@/features/velog/VelogAboutView';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { renderMarkdown } from '@/lib/markdown';

const user = {
  ...DEMO_POST.user,
  profile: { ...DEMO_POST.user.profile, display_name: '벨로거', thumbnail: '/avatar.png' },
};
const post = { ...DEMO_POST, user, thumbnail: '/cover.png' };

async function renderView(view: ReactElement) {
  const routeTree = createRootRoute({ component: () => view });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}

function expectImage(html: string, src: string, width: number, height: number, loading: 'lazy' | 'eager', high = false) {
  const image = html.match(/<img\b[^>]*>/g)?.find((tag) => tag.includes(`src="${src}"`));
  expect(image).toContain(`width="${width}"`);
  expect(image).toContain(`height="${height}"`);
  expect(image).toContain(`loading="${loading}"`);
  expect(image).toContain('decoding="async"');
  expect(image?.includes('fetchPriority="high"')).toBe(high);
}

function expectPage(html: string, title: string) {
  expect(html.match(/<main\b/g)).toHaveLength(1);
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  expect(main.replaceAll('<!-- -->', '')).toContain(`>${title}</h1>`);
}

describe('semantic HTML in server-rendered views', () => {
  test('normalizes offsets and omits invalid dates', () => {
    const html = renderToString(<DisplayDate value="2026-02-03T12:00:00+09:00" />);
    expect(html).toContain('<time dateTime="2026-02-03T03:00:00.000Z">');
    expect(renderToString(<DisplayDate value="invalid" />)).toBe('');
  });

  test('post title, byline, dates and navigation survive Markdown headings', async () => {
    const content = await renderMarkdown('# Overview\n\n## Details');
    const html = await renderView(<PostViewer post={post} {...content} renderedAt={post.released_at} />);
    expectPage(html, post.title);
    expect(html).toMatch(/<main><article\b/);
    expect(html).toMatch(/<h2[^>]*id="overview"[^>]*>Overview<\/h2>/);
    expect(html).toContain('href="#overview"');
    expect(html).toMatch(/<nav[^>]*aria-label="목차"/);
    expect(html).toMatch(/<nav[^>]*aria-label="연관 포스트"/);
    expect(html).toMatch(/<a\b[^>]*rel="author"[^>]*>벨로거<\/a>/);
    expect(html).toContain('src="/avatar.png" alt="벨로거"');
    expect(html).toContain(`src="/cover.png" alt="${post.title}"`);
    expect(html).toContain(`<time dateTime="${post.released_at}">방금 전</time>`);
    for (const comment of post.comments) {
      expect(html).toContain(`id="comment-${comment.id}"`);
      expect(html).toContain(`<time dateTime="${comment.created_at}">`);
    }
  });

  test('missing parents at either level keep their reply toggle without author or date', async () => {
    for (const level of [0, 1]) {
      const parent = {
        id: 'missing', level, deleted: true, user: null, text: null,
        replies_count: 2, created_at: '2018-10-01T12:00:00.000Z',
      };
      const html = await renderView(
        <PostComments postId={post.id} comments={[parent]} count={2} authorId={user.id}
          viewerId={user.id} renderedAt={post.released_at} />,
      );
      expect(html.replaceAll('<!-- -->', '')).toContain('2개의 댓글');
      expect(html).toContain('id="comment-missing"');
      expect(html).toContain('삭제된 댓글입니다.');
      expect(html).toContain('2개의 답글');
      expect(html).not.toContain('<time');
      expect(html).not.toContain('알 수 없음');
      expect(html).not.toContain('>삭제</button>');
    }
  });

  test('post reserves the hero and avatar sizes and names comment links and mobile likes', async () => {
    const commenter = { ...user, username: 'reader', profile: { ...user.profile, thumbnail: '/reader.png' } };
    const comments = [{ ...post.comments[0], user: commenter }];
    const html = await renderView(
      <PostViewer post={{ ...post, comments }} html="" headings={[]} renderedAt={post.released_at} />,
    );
    expectImage(html, '/cover.png', 768, 432, 'eager', true);
    expectImage(html, '/avatar.png', 128, 128, 'lazy');
    expectImage(html, '/reader.png', 54, 54, 'lazy');
    expect(html).toContain('aria-label="reader 프로필"');
    expect(html).toContain(`aria-label="좋아요 ${post.likes}"`);
  });

  test('grid eagerly loads two covers and profile only one, prioritizing the first', async () => {
    const posts = ['a', 'b', 'c'].map((id) => ({ ...post, id, thumbnail: `/${id}.png` }));
    const grid = await renderView(<PostCardGrid posts={posts} forHome />);
    expectImage(grid, '/a.png', 320, 167, 'eager', true);
    expectImage(grid, '/b.png', 320, 167, 'eager');
    expectImage(grid, '/c.png', 320, 167, 'lazy');
    expectImage(grid, '/avatar.png', 24, 24, 'lazy');

    const profile = await renderView(
      <VelogPostsView username={user.username} userTags={{ tags: [], posts_count: 3 }} initialPosts={posts} />,
    );
    expectImage(profile, '/a.png', 768, 402, 'eager', true);
    expectImage(profile, '/b.png', 768, 402, 'lazy');
    expectImage(profile, '/c.png', 768, 402, 'lazy');
  });

  for (const Card of [PostCard, FlatPostCard]) {
    test(`${Card.name} uses the CDN for thumbnails and avatars`, async () => {
      const author = { ...user, profile: { ...user.profile, thumbnail: 'https://images.velog.io/avatar.png' } };
      const card = { ...post, user: author, thumbnail: 'https://images.velog.io/cover.png' };
      const html = await renderView(<Card post={card} />);
      expect(html).toContain('src="https://velog.velcdn.com/cover.png"');
      expect(html).toContain('src="https://velog.velcdn.com/avatar.png"');
    });

    test(`${Card.name} exposes a titled article with author and publication time`, async () => {
      const html = await renderView(<Card post={post} />);
      expect(html).toContain('<article');
      expect(html).toContain(`>${post.title}</h2>`);
      expect(html).toContain(`<time dateTime="${post.released_at}">`);
      expect(html).toContain('rel="author"');
      expect(html).toContain(`aria-label="${post.title}"`);
      expect(html).toContain('src="/cover.png" alt=""');
    });
  }

  test('each feed has a distinct heading and named navigation', async () => {
    for (const [mode, title] of [
      ['trending', '벨로그 트렌딩 포스트'],
      ['curated', '벨로그 추천 포스트'],
      ['recent', '벨로그 최신 포스트'],
      ['feed', '벨로그 피드'],
    ] as const) {
      const html = await renderView(<HomeFeedView mode={mode} initialPosts={[post]} />);
      expectPage(html, title);
      expect(html).toMatch(/<nav[^>]*aria-label="피드 탐색"/);
    }
  });

  test('the initial HTML includes the category disclosure and crawlable links in ranking order', async () => {
    const html = await renderView(<HomeFeedView mode="trending" initialPosts={[post]} categories={['회고록', '보안']} />);
    const nav = html.match(/<nav aria-label="카테고리".*?<\/nav>/)?.[0] ?? '';
    expect(nav).toContain('aria-controls="home-category-links"');
    expect(nav).toContain('aria-expanded="false"');
    expect(nav).toMatch(/>전체<.*href="\/\?category=retrospective".*회고록.*href="\/\?category=security"/);
    expect(nav).not.toContain('aria-hidden="true" href');
    expect(await renderView(<HomeFeedView mode="feed" initialPosts={[]} />)).not.toContain('home-category-links');
  });

  test('the full first page remains crawlable before virtual scrolling starts', async () => {
    const posts = Array.from({ length: 20 }, (_, i) => ({ ...post, id: String(i), url_slug: 'page-' + i }));
    const html = await renderView(<HomeFeedView mode="trending" initialPosts={posts} />);
    expect(html.match(/<article\b/g)).toHaveLength(posts.length);
    expect(html).toContain('role="status"');
    expect(html).not.toContain('>더 보기</button>');
  });

  test('one same-tab sponsor follows three organic cards', async () => {
    const feed = {
      id: 'ad', link: 'https://example.com', title: 'Sponsor', shortDescription: 'Body',
      thumbnail: '/ad.png', userThumbnail: null, displayName: '', startsAt: '', endsAt: '', isDisabled: false,
    };
    const posts = ['a', 'b', 'c', 'd'].map(id => ({ ...post, id, title: 'Title-' + id }));
    const html = await renderView(
      <HomeFeedView mode="trending" initialPosts={posts} sponsorship={{ feed, paths: [] }} />,
    );
    expect(html.match(/rel="sponsored"/g)).toHaveLength(1);
    expect(html).toMatch(/Title-c.*href="https:\/\/example.com".*Sponsored.*Title-d/s);
    expect(html).not.toContain('target="_blank"');
  });

  test('tag detail has one heading', async () => {
    const detail = await renderView(
      <TagDetailView tagName="React" tagInfo={null} initialPosts={[post]} count={1234} nextCursor="token" />,
    );
    expectPage(detail, '# React');
    expect(detail).toContain('1,234');
    expect(detail).not.toContain('더 보기');
    expect(detail).toContain('role="status"');
  });

  test('profile name heads the blog menu and About content', async () => {
    const userInfo = { ...user, is_followed: false, followers_count: 1, followings_count: 0 };
    const html = await renderView(
      <main>
        <UserProfileHeader username={user.username} userInfo={userInfo} activeTab="about" />
        <VelogAboutView initialMarkdown="# Hello" initialHtml="<h1>Hello</h1>" isOwner={false} />
      </main>,
    );
    expectPage(html, user.profile.display_name);
    expectImage(html, '/avatar.png', 128, 128, 'lazy');
    expect(html).toMatch(/<nav[^>]*aria-label="블로그 메뉴"/);
  });

  test('series title heads its dated post list', async () => {
    const series = { id: '1', name: 'Intro', user, series_posts: [{ id: '2', index: 1, post }] };
    const html = await renderView(<SeriesDetailView username={user.username} initialSeries={series} isOwner={false} />);
    expectPage(html, series.name);
    expect(html).toContain(`<time dateTime="${post.released_at}">`);
  });
});
