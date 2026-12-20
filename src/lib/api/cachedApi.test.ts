import { afterEach, describe, expect, test } from 'bun:test';
import { getApiCacheHost } from '@/lib/graphql/client';
import {
  getCachedTrendingPosts,
  getCachedCuratedPosts, getCachedRecentPosts, getCachedTagPosts, getSponsoredFeeds,
  getTrendingPage,
  getTrendingPostsWithCache,
  mapCachedTrendingPost,
} from './cachedApi';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const livePost = {
  id: 'de783ff5-4e4b-48f0-841a-40a27f93e035',
  title: '서류 난사로 진짜 합격이 될까?',
  urlSlug: '서류-난사로-진짜-합격이-될까',
  shortDescription: '아직도 채용공고 노션으로 관리하는 사람?????',
  thumbnail: 'https://velog.velcdn.com/images/moduggagi/post/image.png',
  releasedAt: '2026-12-10T02:23:07.029Z',
  updatedAt: '2026-12-20T01:15:51.935Z',
  user: {
    id: 'b2328dad-3ea4-47f5-a42e-b1a99bd75094',
    username: 'moduggagi',
    displayName: 'MODUGGAGI',
    thumbnail: 'https://velog.velcdn.com/images/moduggagi/profile/image.png',
  },
  likes: 73,
  comments: 6,
};

describe('mapCachedTrendingPost', () => {
  test('maps the live camelCase payload onto PartialPost', () => {
    expect(mapCachedTrendingPost(livePost)).toEqual({
      id: livePost.id,
      title: livePost.title,
      url_slug: livePost.urlSlug,
      short_description: livePost.shortDescription,
      thumbnail: livePost.thumbnail,
      released_at: livePost.releasedAt,
      updated_at: livePost.updatedAt,
      is_private: false,
      likes: 73,
      comments_count: 6,
      tags: [],
      user: {
        id: livePost.user.id,
        username: 'moduggagi',
        is_followed: false,
        profile: {
          id: livePost.user.id,
          display_name: 'MODUGGAGI',
          thumbnail: livePost.user.thumbnail,
          short_bio: '',
          profile_links: {},
        },
        velog_config: null,
      },
    });
  });

  test('accepts a nested user.profile payload', () => {
    const mapped = mapCachedTrendingPost({
      id: 'post-1',
      title: 'Nested',
      urlSlug: 'nested',
      shortDescription: 'bio',
      thumbnail: null,
      releasedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      likes: 1,
      commentsCount: 2,
      tags: ['react'],
      user: {
        id: 'user-1',
        username: 'velopert',
        profile: {
          id: 'profile-1',
          displayName: 'Velopert',
          thumbnail: 'https://example.com/a.png',
          short_bio: 'hello',
          profile_links: { github: 'velopert' },
        },
      },
    });
    expect(mapped.comments_count).toBe(2);
    expect(mapped.tags).toEqual(['react']);
    expect(mapped.user.profile).toEqual({
      id: 'profile-1',
      display_name: 'Velopert',
      thumbnail: 'https://example.com/a.png',
      short_bio: 'hello',
      profile_links: { github: 'velopert' },
    });
  });
});

describe('getCachedTrendingPosts', () => {
  test('fetches /api/trending-posts and maps the array', async () => {
    let seenUrl = '';
    let seenMethod = '';
    const posts = await getCachedTrendingPosts({ timeframe: 'day', limit: 3, offset: 6 }, async (input, init) => {
      seenUrl = String(input);
      seenMethod = init?.method ?? '';
      expect(init?.credentials).toBe('omit');
      return new Response(JSON.stringify([livePost]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    expect(seenMethod).toBe('GET');
    expect(seenUrl).toBe(
      `${getApiCacheHost()}/api/trending-posts?timeframe=day&limit=3&offset=6`,
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url_slug).toBe(livePost.urlSlug);
    expect(posts[0]?.user.profile.display_name).toBe('MODUGGAGI');
  });

  test('throws when the cached response is not ok or not an array', async () => {
    const failing = getCachedTrendingPosts({ timeframe: 'week', limit: 1, offset: 0 }, async () =>
      new Response('missing', { status: 404 }));
    await expect(failing).rejects.toThrow('Failed to fetch trending posts: 404');

    const notArray = getCachedTrendingPosts({ timeframe: 'week' }, async () =>
      new Response(JSON.stringify({ posts: [] }), { status: 200 }));
    await expect(notArray).rejects.toThrow('not an array');
  });
});

describe('getTrendingPostsWithCache', () => {
  test('uses cached posts and does not call GraphQL when the cache returns items', async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify([livePost]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const posts = await getTrendingPostsWithCache({ timeframe: 'week', limit: 20, offset: 0 });
    expect(posts[0]?.id).toBe(livePost.id);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/api/trending-posts?timeframe=week&limit=20&offset=0');
  });

  test('falls back to v3 trendingPosts only when the cache fails, stopping on an empty page', async () => {
    const graphqlPost = { id: 'gql-post', title: 'from graphql', url_slug: 'from-graphql' };
    let cacheCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/trending-posts')) {
        cacheCalls += 1;
        if (cacheCalls === 1) return new Response('upstream down', { status: 502 });
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as { variables?: { input?: { offset?: number } } };
      expect(url).toContain('/graphql');
      expect(body.variables?.input?.offset).toBe(cacheCalls === 1 ? 0 : 20);
      return new Response(JSON.stringify({ data: { trendingPosts: [graphqlPost] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const failed = await getTrendingPostsWithCache({ timeframe: 'month', limit: 5, offset: 0 });
    const empty = await getTrendingPostsWithCache({ timeframe: 'month', limit: 5, offset: 20 });
    expect(failed[0]?.id).toBe('gql-post');
    expect(empty).toEqual([]);
    expect(cacheCalls).toBe(2);
  });
});

test('malformed cached rows trigger v3 and pagination stays on that source', async () => {
  for (const invalid of [null, { id: 1 }, { id: ' ' }, { urlSlug: '' }, { user: {} }]) {
    let calls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('trending-posts')) {
        calls++;
        return Response.json([livePost, invalid && { ...livePost, ...invalid }]);
      }
      return Response.json({ data: { trendingPosts: [{ id: 'v3' }, { id: 'v3' }] } });
    }) as typeof fetch;
    const page = await getTrendingPage({});
    expect(page.posts.map(post => post.id)).toEqual(['v3']);
    expect(page.count).toBe(2);
    expect(page.source).toBe('v3');
    await getTrendingPage({ offset: page.count }, undefined, page.source);
    expect(calls).toBe(1);
  }
});

test('deduplicates cached posts without losing the raw pagination offset', async () => {
  globalThis.fetch = (async (_input: RequestInfo | URL) => Response.json([livePost, livePost])) as typeof fetch;
  const page = await getTrendingPage({});
  expect(page.posts).toHaveLength(1);
  expect(page.count).toBe(2);
  expect(page.source).toBe('cache');
});

test('recent uses the last post as cursor and curated stops on empty', async () => {
  const page = await getCachedRecentPosts({}, async (url, init) => {
    expect(String(url)).toBe(`${getApiCacheHost()}/api/posts`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    return Response.json([livePost, { ...livePost, id: 'last' }]);
  });
  expect(page.cursor).toBe('last');
  expect(page.posts[0].url_slug).toBe(livePost.urlSlug);
  expect(await getCachedCuratedPosts({ cursor: 'a+b' }, async url => {
    expect(String(url)).toEndWith('/api/curated-posts?cursor=a%2Bb');
    return Response.json([]);
  })).toEqual({ posts: [], cursor: null });
});

test('cursor feeds retry twice and propagate the last error', async () => {
  let attempts = 0;
  await expect(getCachedCuratedPosts({}, async () =>
    new Response(null, { status: 500 + ++attempts }))).rejects.toThrow('503');
  expect(attempts).toBe(3);
});

test('tag posts preserve server pagination and distinguish empty from errors', async () => {
  const data = { tagName: 'C++', tagNames: ['C++'], posts: [livePost], count: 44, nextCursor: 'token' };
  const input = { tag: 'C++', limit: 1, cursor: 'x/y' };
  expect(await getCachedTagPosts(input, async url => {
    expect(String(url)).toEndWith('/api/tag-posts?tag=C%2B%2B&limit=1&cursor=x%2Fy');
    return Response.json(data);
  })).toEqual({ ...data, posts: [mapCachedTrendingPost(livePost)] });
  await expect(getCachedTagPosts(input, async () => new Response(null, { status: 404 }))).rejects.toThrow();
  await expect(getCachedTagPosts(input, async () => Response.json({}))).rejects.toThrow();
  expect((await getCachedTagPosts(input, async () =>
    Response.json({ ...data, posts: [], count: 0, nextCursor: null }))).count).toBe(0);
});

test('sponsorship is optional and only links to web URLs', async () => {
  const feed = { id: '1', title: 'Ad', link: 'https://example.com', shortDescription: 'Body',
    thumbnail: null, userThumbnail: null, displayName: 'Company', startsAt: '', endsAt: '', isDisabled: false };
  expect(await getSponsoredFeeds(async url => {
    expect(String(url)).toEndWith('/api/sponsored-feeds');
    return Response.json([feed, { ...feed, link: 'javascript:void(0)' }]);
  })).toEqual([feed]);
  expect(await getSponsoredFeeds(async () => { throw new DOMException('Timeout'); })).toEqual([]);
  expect(await getSponsoredFeeds(async () => new Response(null, { status: 503 }))).toEqual([]);
});
