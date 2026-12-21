import { afterEach, expect, test } from 'bun:test';
import { createWriteSeries } from '@/features/write/writeApi';
import type { SeriesDetail } from '../graphql/types';
import { removePost } from './posts';
import { editSeries, removeSeries } from './series';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('series creation and reordering use membership IDs and keep author metadata', async () => {
  const series: SeriesDetail = {
    id: 's', name: 'first',
    user: { id: 'u', username: 'user', profile: {
      id: 'profile', display_name: 'user', short_bio: '', thumbnail: null, profile_links: {},
    } },
    series_posts: [
      { id: 'link-1', index: 1, post: {
        id: 'post-1', title: 'title', thumbnail: null, short_description: '', url_slug: 'title', released_at: null,
      } },
      { id: 'link-2', index: 2, post: null },
    ],
  };
  const posts = [...series.series_posts].reverse();
  globalThis.fetch = (async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (init?.method === 'POST') {
      expect(String(url)).toBe('https://v3.velog.io/api/series/v3');
      expect(body).toEqual({ name: 'first', url_slug: 'first' });
      return Response.json({ id: 's', ...body }, { status: 201 });
    }
    expect(String(url)).toBe('https://v3.velog.io/api/series/v3/s');
    expect(init?.method).toBe('PATCH');
    expect(body).toEqual({ name: 'second', series_order: ['link-2', 'link-1'] });
    return Response.json({ id: 's', name: 'second', series_posts: posts });
  }) as typeof fetch;
  expect((await createWriteSeries('first', 'first')).id).toBe('s');
  expect(await editSeries(series, 'second', posts)).toEqual({ ...series, name: 'second', series_posts: posts });
});

test('post and series deletion require an empty success response', async () => {
  for (const [resource, remove] of [['posts', removePost], ['series', removeSeries]] as const) {
    globalThis.fetch = (async (url, init) => {
      expect(String(url)).toBe('https://v3.velog.io/api/' + resource + '/v3/item');
      expect(init?.method).toBe('DELETE');
      expect(init?.body).toBeUndefined();
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    await expect(remove('item')).resolves.toBeUndefined();
    globalThis.fetch = (async (_url) => Response.json({ message: 'Denied' }, { status: 403 })) as typeof fetch;
    await expect(remove('item')).rejects.toMatchObject({ status: 403 });
  }
});
