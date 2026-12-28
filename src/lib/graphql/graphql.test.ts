import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { graphqlFetch } from './client';
import { getPostBySlug, getReadingList, getRecommendedPosts, GET_PUBLISH_SETTINGS } from './post';
import { getSeriesDetail, getTagInfo, getUserPosts, GET_SERIES, GET_TAG } from './index';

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
  test('GraphQL enforces the 30s deadline even with a caller signal', async () => {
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
        graphqlFetch({ query: 'query { post { id } }', signal: new AbortController().signal }),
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
    expect(calls[0]?.url).toBe('https://v3.velog.io/graphql');
    expect(calls[0]?.body.query).toContain('recommended_posts');
    expect(calls[0]?.body.variables).toEqual({ input: { id: 'current' } });
    expect(result.map(post => post.id)).toEqual(['first', 'second']);
    mockGraphql({ post: null });
    expect(await getRecommendedPosts('gone')).toEqual([]);
  });

  test('post detail keeps viewer state and sends SSR cookies separately from input', async () => {
    const calls = mockGraphql({ post: { id: 'p1', liked: true, user: { is_trusted_writer: false } } });
    const post = await getPostBySlug('velog', 'slug', 'a=1');
    expect(post?.liked).toBe(true);
    expect(post?.user.is_trusted_writer).toBe(false);
    expect(calls[0]?.body.query).toMatch(/\buser\s*\{[^{}]*\bis_trusted_writer\b/);
    expect(calls[0]?.cookie).toBe('a=1');
    expect(calls[0]?.body.query).toContain('liked: is_liked');
    expect(calls[0]?.body.variables).toEqual({ input: { username: 'velog', url_slug: 'slug' } });
    expect(GET_PUBLISH_SETTINGS).toContain('currentUser');
    expect(GET_PUBLISH_SETTINGS).toContain('is_trusted');
  });

  test('drafts and both reading lists send typed input objects', async () => {
    const calls = mockGraphql({ posts: [{ id: 'p1' }], readingList: [{ id: 'p2' }] });
    const input = { username: 'velog', temp_only: true, cursor: 'c1', limit: 20 };
    const posts = await getUserPosts(input, 'a=1');
    expect(posts.map(post => post.id)).toEqual(['p1']);
    expect(calls[0]?.url).toBe('https://v3.velog.io/graphql');
    expect(calls[0]?.cookie).toBe('a=1');
    expect(calls[0]?.body.variables).toEqual({ input });
    for (const type of ['LIKED', 'READ'] as const) {
      const reading = await getReadingList({ type, limit: 10, cursor: 'c2' });
      expect(reading.map(post => post.id)).toEqual(['p2']);
      expect(calls.at(-1)?.body.variables).toEqual({ input: { type, limit: 10, cursor: 'c2' } });
    }
  });

  test('tag uses a name and series uses an input object', async () => {
    const calls = mockGraphql({ tag: null, series: { id: 's1', name: '연재' } });
    expect(GET_TAG).toContain('posts_count');
    expect(GET_SERIES).toContain('series_posts');
    expect(GET_SERIES).toContain('profile_links');
    await expect(getTagInfo('리액트')).resolves.toBeNull();
    expect(calls[0]?.body.variables).toEqual({ name: '리액트' });
    const input = { username: 'velog', url_slug: 'series' };
    const series = await getSeriesDetail(input);
    expect(series?.id).toBe('s1');
    expect(calls[1]?.body.variables).toEqual({ input });
  });
});
