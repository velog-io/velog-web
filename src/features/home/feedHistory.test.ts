import { afterEach, expect, test } from 'bun:test';
import { mapCachedTrendingPost } from '@/lib/api/cachedApi';
import { readFeed, saveFeed } from './feedHistory';

const posts = [mapCachedTrendingPost({ id: '1', user: { username: 'a' }, urlSlug: 'post' })];

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('saved posts and scroll are isolated by tab and consumed once', () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  saveFeed('curated', posts, 1200);
  expect(values.get('curatedPostsScroll')).toBe('1200');
  expect(readFeed('recent')).toBeNull();
  expect(readFeed('curated')).toEqual({ posts, scroll: 1200 });
  expect(readFeed('curated')).toBeNull();
  values.set('recentPosts', '{');
  values.set('recentPostsScroll', '1');
  expect(readFeed('recent')).toBeNull();
  expect(values.size).toBe(0);
});

test('unavailable session storage does not block navigation', () => {
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, get() { throw new Error('blocked'); },
  });
  saveFeed('recent', posts, 42);
  expect(readFeed('recent')).toBeNull();
});
