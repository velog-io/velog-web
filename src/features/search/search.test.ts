import { existsSync } from 'node:fs';
import { afterEach, expect, test } from 'bun:test';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { searchParams, searchSort } from './search';

test('search URLs keep the author and sort when editing or clearing the keyword', () => {
  for (const sort of ['likes', 'latest', 'oldest'] as const) {
    const params = searchParams({ q: 'react', username: 'velopert', sort });
    expect(searchParams({ ...params, q: '  리액트 ' })).toEqual({ q: '리액트', username: 'velopert', sort });
    expect(searchParams({ ...params, q: '  ' })).toEqual({ q: undefined, username: 'velopert', sort });
  }
});

test('unrecognized sorts fall back to the default and numeric keywords survive router parsing', () => {
  for (const sort of ['relevance', 'recent', '', 1, ['latest'], undefined]) {
    expect(searchSort(sort)).toBe('relevance');
    expect(searchParams({ q: 2026, sort })).toEqual({ q: '2026', username: undefined, sort: undefined });
  }
});

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const serverEntry = import.meta.dir + '/../../../dist/server/server.js';

test.skipIf(!existsSync(serverEntry))('a shared likes link selects 추천 많은 순 and preserves the sort menu order', async () => {
  const { default: handler } = await import(serverEntry);
  const sorts: (string | null)[] = [];
  globalThis.fetch = (async url => {
    sorts.push(new URL(String(url)).searchParams.get('sort'));
    return Response.json({ count: 0, posts: [], next_cursor: null });
  }) as typeof fetch;

  const response = await handler.fetch(new Request('http://localhost/search?q=react&sort=likes'));
  const html = await response.text();
  expect(sorts).toEqual(['likes']);
  const options = Array.from(html.matchAll(/<option value="([^"]+)"([^>]*)>([^<]+)<\/option>/g),
    ([, value, attrs, label]) => [value, label, attrs.includes('selected')]);
  expect(options).toEqual([
    ['relevance', '정확도순', false],
    ['likes', '추천 많은 순', true],
    ['latest', '최신순', false],
    ['oldest', '오래된순', false],
  ]);
});

test.skipIf(!existsSync(serverEntry))('SSR renders the sorted REST results for the signed-in user', async () => {
  const { default: handler } = await import(serverEntry);
  const calls: string[] = [];
  globalThis.fetch = (async (url, init) => {
    if (String(url).endsWith('/graphql')) {
      return Response.json({ data: { currentUser: DEMO_POST.user } });
    }
    calls.push(String(url));
    expect(new Headers(init?.headers).get('cookie')).toBe('access_token=test');
    return Response.json({ count: 162575, posts: [{ ...DEMO_POST, is_private: true }], next_cursor: 'more' });
  }) as typeof fetch;

  const response = await handler.fetch(new Request('http://localhost/search?q=react&username=velopert&sort=latest', {
    headers: { cookie: 'access_token=test' },
  }));
  const html = (await response.text()).split('</main>')[0];
  expect(calls).toEqual(['https://v3.velog.io/api/posts/v3/search?keyword=react&sort=latest&limit=20&username=velopert']);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(html).toContain('162,575');
  expect(html).toContain('value="latest" selected');
  expect(html).toContain(DEMO_POST.title);
  expect(html).toContain('비공개');
});

test.skipIf(!existsSync(serverEntry))('SSR distinguishes empty results from retryable search errors', async () => {
  const { default: handler } = await import(serverEntry);
  for (const status of [200, 503]) {
    globalThis.fetch = (async _url => Response.json({ count: 0, posts: [], next_cursor: null }, { status })) as typeof fetch;
    const response = await handler.fetch(new Request('http://localhost/search?q=react'));
    const html = await response.text();
    expect(html.includes('검색 결과가 없습니다.')).toBe(status === 200);
    expect(html.includes('다시 시도')).toBe(status === 503);
    if (status === 503) expect(response.headers.get('cache-control')).toContain('no-store');
  }
});

test.skipIf(!existsSync(serverEntry))('SSR highlights escaped search cards and prioritizes a matching tag', async () => {
  const { default: handler } = await import(serverEntry);
  const post = {
    ...DEMO_POST, title: 'Recat <b>기초</b>', thumbnail: null,
    short_description: '첫 문장이 길어도 '.repeat(8) + 'React 예시',
    tags: ['JavaScript', 'Web', 'React'],
  };
  globalThis.fetch = (async _url => Response.json({
    count: 2, posts: [post, { ...post, id: 'two', thumbnail: 'https://example.org/thumbnail.jpg' }],
    next_cursor: null,
  })) as typeof fetch;
  const response = await handler.fetch(new Request('http://localhost/search?q=react'));
  const html = await response.text();
  const cards = html.match(/<article\b.*?<\/article>/gs) ?? [];
  expect(cards).toHaveLength(2);
  expect(cards[0]).toContain('<mark>Recat</mark> &lt;b&gt;기초&lt;/b&gt;');
  expect(cards[0]).toMatch(/<p>….*<mark>React<\/mark> 예시<\/p>/);
  expect(cards[0]).toContain('href="/tags/React"');
  expect(cards[0]).toContain('#<mark>React</mark>');
  expect(cards[0]).toContain('placeholder');
  expect(cards[1]).toContain('src="https://example.org/thumbnail.jpg"');
});
