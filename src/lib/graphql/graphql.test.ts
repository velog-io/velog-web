import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { graphqlFetch } from './client';
import { getPostList, getPostStats, getReadingList, getRecommendedPosts, GET_POST_LIST, GET_STATS } from './post';
import { getSeriesDetail, getTagInfo, getTags, GET_SERIES, GET_TAG } from './index';
import { getCurrentUser, logoutUser, GET_CURRENT_USER, LOGOUT } from './user';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockGraphql(data: unknown) {
  const calls: Array<{ url: string; body: { query: string; variables?: Record<string, unknown> }; cookie?: string }> =
    [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const headers = init.headers as Record<string, string>;
    calls.push({
      url,
      body: JSON.parse(String(init.body)),
      cookie: headers.Cookie,
    });
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

describe('graphql helpers', () => {
  test('v2 and v3 enforce the 30s deadline even with a caller signal', async () => {
    const deadline = new AbortController();
    const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    globalThis.fetch = (async (_url, init) => {
      const signal = init!.signal!;
      return new Response(new ReadableStream({
        start(controller) {
          signal.addEventListener('abort', () => controller.error(signal.reason));
        },
      }));
    }) as typeof fetch;
    try {
      const results = Promise.allSettled([
        graphqlFetch({ query: 'query { post { id } }' }),
        graphqlFetch({ endpoint: 'v3', query: 'query { post { id } }', signal: new AbortController().signal }),
      ]);
      expect(timeout.mock.calls).toEqual([[30_000], [30_000]]);
      const reason = new DOMException('Timed out', 'TimeoutError');
      await Promise.resolve();
      deadline.abort(reason);
      expect(await results).toEqual([{ status: 'rejected', reason }, { status: 'rejected', reason }]);
    } finally {
      timeout.mockRestore();
    }
  });

  test('caller cancellation takes effect before the GraphQL deadline', async () => {
    const caller = new AbortController();
    globalThis.fetch = (async (_url, init) => {
      caller.abort();
      init!.signal!.throwIfAborted();
      return Response.json({ data: {} });
    }) as typeof fetch;
    await expect(graphqlFetch({ query: 'query { post { id } }', signal: caller.signal })).rejects.toBe(caller.signal.reason);
  });

  test('post recommendations preserve ranking and exclude duplicates and unpublished cards', async () => {
    const card = { id: 'first', user: { username: 'someone' }, url_slug: 'post', is_temp: false, is_private: false };
    const calls = mockGraphql({ post: { recommended_posts: [
      null, { ...card, id: 'current' }, card, { ...card, id: 'draft', is_temp: true },
      { ...card, id: 'secret', is_private: true }, { ...card, id: 'missing', user: null },
      card, { ...card, id: 'second' },
    ] } });
    const result = await getRecommendedPosts('current');
    expect(calls[0]?.url).toBe('https://v2.velog.io/graphql');
    expect(calls[0]?.body.query).toContain('recommended_posts');
    expect(calls[0]?.body.variables).toEqual({ id: 'current' });
    expect(result.map(post => post.id)).toEqual(['first', 'second']);
    mockGraphql({ post: null });
    expect(await getRecommendedPosts('gone')).toEqual([]);
  });

  test('queries keep velog field names', () => {
    expect(GET_POST_LIST).toContain('posts(');
    expect(GET_POST_LIST).toContain('temp_only: $temp_only');
    expect(GET_POST_LIST).toContain('short_description');
    expect(GET_STATS).toContain('count_by_day');
    expect(GET_TAG).toContain('posts_count');
    expect(GET_SERIES).toContain('series_posts');
    expect(GET_SERIES).toContain('profile_links');
    expect(GET_CURRENT_USER).toContain('is_trusted');
    expect(LOGOUT).toContain('logout');
  });

  test('getPostList, getReadingList and getPostStats pass variables', async () => {
    const calls = mockGraphql({
      posts: [{ id: 'p1' }],
      readingList: [{ id: 'p2' }],
      getStats: { total: 3, count_by_day: [{ count: 1, day: '2026-01-01' }] },
    });

    const posts = await getPostList(
      { username: 'velog', temp_only: true, tag: 'react', cursor: 'c1', limit: 20 },
      'a=1',
    );
    expect(posts.map((post) => post.id)).toEqual(['p1']);
    expect(calls[0]?.url).toBe('https://v2.velog.io/graphql');
    expect(calls[0]?.cookie).toBe('a=1');
    expect(calls[0]?.body.variables).toEqual({
      username: 'velog',
      temp_only: true,
      tag: 'react',
      cursor: 'c1',
      limit: 20,
    });

    const reading = await getReadingList({ type: 'LIKED', limit: 10 });
    expect(reading.map((post) => post.id)).toEqual(['p2']);
    expect(calls[1]?.body.variables).toEqual({ type: 'LIKED', limit: 10 });

    await expect(getPostStats('post-1')).resolves.toEqual({
      total: 3,
      count_by_day: [{ count: 1, day: '2026-01-01' }],
    });
    expect(calls[2]?.body.variables).toEqual({ post_id: 'post-1' });
  });

  test('tag, series and user helpers read the v2 payload', async () => {
    const calls = mockGraphql({
      tags: [{ id: 't1', name: 'react' }],
      tag: null,
      series: { id: 's1', name: '연재' },
      auth: { id: 'u1', username: 'velog' },
      logout: true,
    });

    const tags = await getTags({ sort: 'trending', limit: 12 });
    expect(tags.map((tag) => tag.name)).toEqual(['react']);
    expect(calls[0]?.body.variables).toEqual({ sort: 'trending', limit: 12 });

    await expect(getTagInfo('리액트')).resolves.toBeNull();
    expect(calls[1]?.body.variables).toEqual({ name: '리액트' });

    const series = await getSeriesDetail({ username: 'velog', url_slug: 'series' });
    expect(series?.id).toBe('s1');
    expect(series?.name).toBe('연재');

    const user = await getCurrentUser('token=1');
    expect(user?.username).toBe('velog');
    expect(calls[3]?.cookie).toBe('token=1');

    await expect(logoutUser()).resolves.toBe(true);
  });
});
