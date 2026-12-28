import { afterEach, expect, test } from 'bun:test';
import { DEMO_POST } from '../graphql/demoPost';
import { searchPosts } from './posts';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('search defaults to relevance and returns the exact total and opaque cursor even for a short page', async () => {
  const cursor = 'a+/b=&';
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe('https://v3.velog.io/api/posts/v3/search?keyword=C%2B%2B+%26+React&sort=relevance&limit=20');
    expect(init?.method).toBe('GET');
    expect(new Headers(init?.headers).get('cookie')).toBe('access_token=test');
    return Response.json({
      posts: [{ ...DEMO_POST, likes: null, user: { id: 'u', username: 'writer', profile: null } }],
      count: 162575, next_cursor: cursor,
    });
  }) as typeof fetch;
  const page = await searchPosts({ keyword: 'C++ & React' }, { cookieHeader: 'access_token=test' });
  expect(page).toMatchObject({ total: 162575, next: cursor });
  expect(page.posts[0]).toMatchObject({
    likes: 0, updated_at: DEMO_POST.updated_at, user: { profile: { display_name: 'writer' } },
  });
});

test('sorted user search sends the cursor verbatim and stops at null even on a full page', async () => {
  for (const sort of ['likes', 'latest', 'oldest'] as const) {
    const input = { keyword: '리액트', username: 'a+b', sort, limit: 1, cursor: 'a+/b=&' };
    globalThis.fetch = (async url => {
      const params = new URL(String(url)).searchParams;
      expect(Object.fromEntries(params)).toEqual({ ...input, limit: '1' });
      return Response.json({ posts: [DEMO_POST], count: 12000, next_cursor: null });
    }) as typeof fetch;
    const page = await searchPosts(input);
    expect(page.posts).toHaveLength(1);
    expect(page.next).toBeNull();
  }
});

test('search distinguishes failed, malformed and aborted requests from no matches', async () => {
  for (const status of [503, 200]) {
    globalThis.fetch = (async _url => Response.json({ message: 'failed' }, { status })) as typeof fetch;
    await expect(searchPosts({ keyword: 'react' })).rejects.toThrow();
  }
  const controller = new AbortController();
  globalThis.fetch = (async (_, init) => {
    controller.abort();
    init?.signal?.throwIfAborted();
    return Response.json({ posts: [], count: 0, next_cursor: null });
  }) as typeof fetch;
  await expect(searchPosts({ keyword: 'react' }, { signal: controller.signal }))
    .rejects.toMatchObject({ name: 'AbortError' });
});
