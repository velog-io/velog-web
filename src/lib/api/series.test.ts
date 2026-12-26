import { afterEach, expect, test } from 'bun:test';
import { getUserSeriesPage, hasSeriesSlug, uniqueSeries } from './series';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('uses the raw page boundary, including unnamed rows, and preserves REST order', async () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    id: String(index), name: 'series ' + index, url_slug: String(index),
    description: null, thumbnail: null, created_at: '', updated_at: '', posts_count: 0,
  }));
  const requests: string[] = [];
  globalThis.fetch = (async (url, init) => {
    requests.push(String(url));
    expect(init?.method).toBe('GET');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    if (requests.length === 1) {
      expect(new Headers(init?.headers).get('Cookie')).toBe('access_token=test');
      return Response.json([
        ...rows.slice(0, 18), { ...rows[18], url_slug: null }, { ...rows[19], name: null },
      ]);
    }
    return Response.json([rows[17], { id: '20', name: 'A', url_slug: 'a' }]);
  }) as typeof fetch;
  const first = await getUserSeriesPage('a+b', { cookieHeader: 'access_token=test' });
  expect(requests).toEqual(['https://v3.velog.io/api/series/v3?username=a%2Bb&limit=20']);
  expect(first.items).toHaveLength(19);
  expect(first.items.filter(hasSeriesSlug)).toEqual(rows.slice(0, 18));
  expect(first.next).toBe('19');

  const second = await getUserSeriesPage('a+b', { cursor: first.next });
  expect(requests[1]).toBe(requests[0] + '&cursor=19');
  expect(second.next).toBeNull();
  const items = uniqueSeries([...first.items, ...second.items]);
  expect(items.map(item => item.id)).toEqual([...rows.slice(0, 19).map(row => row.id), '20']);
  const created = { id: '20', name: 'created' };
  expect(uniqueSeries([created, ...items])).toEqual([created, ...first.items]);
});

test('empty series pages terminate and errors remain retryable', async () => {
  for (const status of [400, 404, 503, 200]) {
    globalThis.fetch = (async (_url) => Response.json({ name: 'Error', message: 'failed' }, { status })) as typeof fetch;
    await expect(getUserSeriesPage('writer')).rejects.toThrow();
  }
  globalThis.fetch = (async (_url) => Response.json([])) as typeof fetch;
  expect(await getUserSeriesPage('writer')).toEqual({ items: [], next: null });
});

test('cancelling the query aborts the REST request', async () => {
  const controller = new AbortController();
  globalThis.fetch = (async (_, init) => {
    controller.abort();
    init?.signal?.throwIfAborted();
    return Response.json([]);
  }) as typeof fetch;
  await expect(getUserSeriesPage('writer', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
});
