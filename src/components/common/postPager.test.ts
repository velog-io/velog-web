import { expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { createPostPager, cursorPage, offsetPage, POST_PAGE_SIZE } from './postPager';

const posts = Array.from({ length: POST_PAGE_SIZE }, (_, i) => ({ ...DEMO_POST, id: String(i) }));

test('concurrent scroll events fetch a page once and preserve raw offsets across duplicates', async () => {
  const pager = createPostPager(offsetPage([posts[0], posts[0]], 0, POST_PAGE_SIZE));
  const offsets: number[] = [];
  const fetchPage = async (offset: number) => {
    offsets.push(offset);
    return offsetPage([posts[0], posts[1], posts[1]], offset, POST_PAGE_SIZE);
  };
  await Promise.all([pager.load(fetchPage), pager.load(fetchPage)]);
  expect(offsets).toEqual([POST_PAGE_SIZE]);
  expect(pager.getSnapshot().posts).toEqual(posts.slice(0, 2));
  expect(pager.getSnapshot().next).toBe(POST_PAGE_SIZE * 2);
  await pager.load(fetchPage);
  expect(pager.getSnapshot().next).toBeNull();
});

test('failed pages keep their cursor for retry and stop on a repeated cursor', async () => {
  const pager = createPostPager<string>({ posts: [posts[0]], next: 'cursor' });
  await pager.load(async () => { throw new Error('offline'); });
  expect(pager.getSnapshot()).toMatchObject({ status: 'error', next: 'cursor', posts: [posts[0]] });
  await pager.load(async cursor => ({ posts: [posts[1]], next: cursor }));
  expect(pager.getSnapshot()).toMatchObject({ status: 'idle', next: null, posts: posts.slice(0, 2) });
});

test('offset pagination respects updated totals and stops on empty pages', () => {
  expect(offsetPage(posts, 0, 20, 21).next).toBe(20);
  expect(offsetPage([posts[0]], 20, 1, 21).next).toBeNull();
  expect(offsetPage([], 20, 0, 100).next).toBeNull();
});

test('deleting a draft updates the cursor and a page in flight cannot restore it', async () => {
  const pager = createPostPager(cursorPage(posts));
  pager.remove(posts.at(-1)!.id);
  expect(pager.getSnapshot().next).toBe(posts.at(-2)!.id);
  const loading = pager.load(async () => cursorPage([posts[0], { ...DEMO_POST, id: 'new' }]));
  pager.remove(posts[0].id);
  await loading;
  expect(pager.getSnapshot().posts.map(post => post.id)).toEqual([...posts.slice(1, -1).map(post => post.id), 'new']);
  expect(pager.getSnapshot().next).toBeNull();
});

test('an empty response ends loading even if the server sends another cursor', async () => {
  const pager = createPostPager<string>({ posts, next: 'start' });
  const states: string[] = [];
  pager.subscribe(() => states.push(pager.getSnapshot().status));
  await pager.load(async () => ({ posts: [], next: 'unused' }));
  expect(pager.getSnapshot()).toMatchObject({ posts, status: 'idle', next: null });
  await pager.load(async () => { throw new Error('should never fetch again'); });
  expect(states).toEqual(['loading', 'idle']);
});

test('search follows advancing cursors across empty and duplicate pages until null', async () => {
  const pager = createPostPager<string>({ posts: [posts[0]], next: 'a', total: 162575 });
  const cursors: string[] = [];
  const load = () => pager.load(async cursor => {
    cursors.push(cursor);
    const options = { continueOnEmpty: true, total: 162576 };
    if (cursor === 'a') return { ...options, posts: [], next: 'b' };
    if (cursor === 'b') return { ...options, posts: [posts[0]], next: 'c' };
    return { ...options, posts: [posts[1]], next: null };
  });
  for (let i = 0; i < 4; i++) await load();
  expect(cursors).toEqual(['a', 'b', 'c']);
  expect(pager.getSnapshot()).toMatchObject({ posts: posts.slice(0, 2), total: 162576, next: null });
});

test('a late page only updates its originating pager after a sort change', async () => {
  const previous = createPostPager({ posts: [posts[0]], next: 'a' });
  const request = previous.load(async () => ({ posts: [posts[1]], next: null }));
  const current = createPostPager({ posts: [posts[2]], next: 'b' });
  await request;
  expect(current.getSnapshot()).toMatchObject({ posts: [posts[2]], next: 'b' });
});
