import { afterEach, describe, expect, test } from 'bun:test';
import {
  followUser,
  unfollowUser,
  getTrendingPosts,
  getUserFollowInfo,
  searchPosts,
} from './v3';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('v3 graphql helpers', () => {
  test('routes trendingPosts and searchPosts to the v3 GraphQL endpoint', async () => {
    const calls: Array<{ url: string; body: { query: string; variables?: Record<string, unknown> } }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? '{}')),
      });
      return new Response(
        JSON.stringify({
          data: {
            trendingPosts: [],
            searchPosts: { count: 2, posts: [] },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    await getTrendingPosts({ timeframe: 'month', limit: 12, offset: 24 });
    const search = await searchPosts({ keyword: 'tanstack', username: 'velopert' });

    expect(calls[0]?.url).toContain('v3.velog.io/graphql');
    expect(calls[0]?.body.variables).toEqual({ input: { timeframe: 'month', limit: 12, offset: 24 } });
    expect(calls[1]?.body.variables).toEqual({
      input: { keyword: 'tanstack', username: 'velopert', offset: 0, limit: 20 },
    });
    expect(search.count).toBe(2);
  });

  test('passes input objects for user and follow queries', async () => {
    const calls: Array<{ body: { query: string; variables?: Record<string, unknown> } }> = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(
        JSON.stringify({
          data: {
            user: { id: 'user-1', username: 'velopert', is_trusted_writer: true },
            follow: true,
            unfollow: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const user = await getUserFollowInfo('velopert');
    const followed = await followUser('user-1');
    const unfollowed = await unfollowUser('user-2');

    expect(user?.is_trusted_writer).toBe(true);
    expect(calls[0]?.body.query).toMatch(/\buser\(input: \$input\)\s*\{[^{}]*\bis_trusted_writer\b/);
    expect(calls[0]?.body.variables).toEqual({ input: { username: 'velopert' } });
    expect(calls[1]?.body.variables).toEqual({ input: { followingUserId: 'user-1' } });
    expect(followed).toBe(true);
    expect(calls[2]?.body.variables).toEqual({ input: { followingUserId: 'user-2' } });
    expect(unfollowed).toBe(true);
  });
});
