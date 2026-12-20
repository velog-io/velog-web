import { afterEach, expect, test } from 'bun:test';
import { createPostPager, offsetPage } from '@/components/common/postPager';
import { mapCachedTrendingPost } from '@/lib/api/cachedApi';
import { readFeed, saveFeed, shouldReloadFeed } from './feedHistory';

const posts = [mapCachedTrendingPost({ id: '1', user: { username: 'a' }, urlSlug: 'post' })];
const measurements = { width: 390, rows: [{ key: 0, index: 0, size: 360, start: 160, end: 520, lane: 0 }] };

function mockStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  return values;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('back resumes trending at the raw offset after filtered and duplicate rows', async () => {
  mockStorage();
  const pager = createPostPager(offsetPage(posts, 0, 20));
  await pager.load(async offset => offsetPage([...posts, { ...posts[0], id: '2' }], offset, 20));
  const { posts: loaded, next } = pager.getSnapshot();
  saveFeed('home', 'trending:week:cache', { posts: loaded, next, scroll: 3150, measurements });
  const reload = (key: string) => shouldReloadFeed({ location: { state: { __TSR_key: key, __TSR_index: 0 } } });
  expect(reload('new')).toBeUndefined();
  expect(reload('home')).toBe(false);
  expect(readFeed('home', 'trending:day:cache')).toBeNull();
  expect(readFeed('home', 'trending:week:v3')).toBeNull();
  const saved = readFeed('home', 'trending:week:cache')!;
  expect(saved).toEqual({ posts: loaded, next: 40, scroll: 3150, measurements });
  expect(reload('home')).toBeUndefined();
  const offsets: Array<number | string> = [];
  await createPostPager(saved).load(async offset => {
    offsets.push(offset);
    return { posts: [], next: null };
  });
  expect(offsets).toEqual([40]);
});

test('cursor and end of list are restored once for the original history entry only', () => {
  const values = mockStorage();
  for (const next of ['cursor', null]) {
    const page = { posts, next, scroll: 1200 };
    saveFeed('first', 'curated', page);
    expect(readFeed('first', 'recent')).toBeNull();
    expect(readFeed('fresh', 'curated')).toBeNull();
    expect(readFeed('first', 'curated')).toEqual(page);
    expect(readFeed('first', 'curated')).toBeNull();
    expect(values.size).toBe(0);
  }
});

test('public feeds survive document navigation and reject invalid storage', () => {
  const values = mockStorage();
  const page = { posts, next: 'cursor', scroll: 150, measurements };
  const key = 'velog:home:recent';
  values.set(key, JSON.stringify({ entry: 'back', listKey: 'recent', page }));
  expect(readFeed('back', 'recent')).toEqual(page);
  expect(values.size).toBe(0);
  values.set(key, '{');
  expect(readFeed('back', 'recent')).toBeNull();
  values.set(key, JSON.stringify({ entry: 'back', listKey: 'recent', page: { ...page, next: 40 } }));
  expect(readFeed('back', 'recent')).toBeNull();
});

test('personalized feed snapshots stay in memory and are scoped to the viewer', () => {
  const values = mockStorage();
  const page = { posts, next: 40, scroll: 2000 };
  saveFeed('private', 'feed:user1', page);
  expect(values.size).toBe(0);
  expect(readFeed('private', 'feed:user2')).toBeNull();
  expect(readFeed('private', 'feed:user1')).toEqual(page);
});

test('unavailable session storage still allows in-app back navigation', () => {
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, get() { throw new Error('blocked'); },
  });
  const page = { posts, next: 'cursor', scroll: 42 };
  saveFeed('blocked', 'recent', page);
  expect(readFeed('blocked', 'recent')).toEqual(page);
  expect(readFeed('blocked', 'recent')).toBeNull();
});
