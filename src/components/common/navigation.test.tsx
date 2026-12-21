import { DisplayDate, RenderTime } from './DisplayDate';
import { expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { PostHead } from '@/features/post/PostHead';
import { isSocialRegistration, registrationNext, Route as Register } from '@/routes/register';
import { Route as Profile } from '@/routes/$username/index';
import { Route as Tag } from '@/routes/tags/$tag';
import { FlatPostCard } from './FlatPostCard';

test('recognizes parsed social callbacks and rejects false or unsupported values', () => {
  for (const value of [1, '1', true, 'true']) expect(isSocialRegistration(value)).toBe(true);
  for (const value of [0, '0', false, 'false', undefined, 2]) expect(isSocialRegistration(value)).toBe(false);
});

test('registration never consumes a code in the server loader and preserves only local return paths', () => {
  expect(Register.options.loader).toBeUndefined();
  expect(registrationNext('/search?q=velog&sort=recent')).toBe('/search?q=velog&sort=recent');
  expect(registrationNext('/@name/한글')).toBe('/@name/%ED%95%9C%EA%B8%80');
  expect(registrationNext('/@name/%ED%95%9C')).toBe('/@name/%ED%95%9C');
  for (const value of [undefined, 123, 'https://example.com', '//example.com', '/\\example.com', '/..//example.com']) {
    expect(registrationNext(value)).toBe('/');
  }
});

test('profile navigation redirects and router-decoded tags keep literal escapes', () => {
  const beforeLoad = Profile.options.beforeLoad!;
  try {
    beforeLoad({ params: { username: '@alice' } } as Parameters<typeof beforeLoad>[0]);
    throw new Error('Expected redirect');
  } catch (error) {
    expect(error).toMatchObject({ options: { to: '/$username/posts', params: { username: '@alice' } } });
  }
  const head = Tag.options.head!;
  expect(head({ params: { tag: '100% %23' } } as Parameters<typeof head>[0]))
    .toMatchObject({
      meta: expect.arrayContaining([{ title: '#100% %23 - velog' }]),
      links: expect.arrayContaining([{ rel: 'canonical', href: 'https://velog.io/tags/100%25%20%2523' }]),
    });
});

test('both post tag links preserve punctuation', async () => {
  const post = { ...DEMO_POST, tags: ['C++', 'C#'] };
  const routeTree = createRootRoute({
    component: () => <>
      <FlatPostCard post={post} />
      <PostHead post={post} headings={[]} renderedAt={post.released_at} followed={false} onToggleFollow={() => {}} />
    </>,
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  for (const tag of post.tags) {
    expect(html.split('href="/tags/' + encodeURIComponent(tag) + '"')).toHaveLength(3);
  }
});

test('relative dates use the serialized render time', () => {
  const renderedAt = Date.parse('2026-02-03T12:00:00Z');
  expect(renderToString(
    <RenderTime value={renderedAt}><DisplayDate value="2026-02-03T11:55:00Z" /></RenderTime>,
  )).toBe('<time dateTime="2026-02-03T11:55:00.000Z">5분 전</time>');
});
