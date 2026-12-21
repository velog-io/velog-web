import { afterEach, expect, test } from 'bun:test';
import { fetchWriteSeriesList, loadWritePage, savePost, savePostHistory } from './writeApi';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('only a matching trusted author skips Turnstile in the publish settings', async () => {
  const user = { id: 'author', username: 'writer' };
  const seriesList = [{ id: 'series', name: 'Series', url_slug: 'series' }];
  for (const [auth, required] of [
    [{ id: user.id, is_trusted: true }, false],
    [{ id: user.id, is_trusted: false }, true],
    [{ id: 'other', is_trusted: true }, true],
    [null, true],
  ] as const) {
    let query = '';
    globalThis.fetch = (async (_, init) => {
      query = JSON.parse(String(init?.body)).query;
      return Response.json({ data: { currentUser: auth, seriesList } });
    }) as typeof fetch;
    const settings = await loadWritePage(null, user);
    expect(query).toContain('is_trusted');
    expect(query).toContain('seriesList');
    expect(settings.requiresTurnstile).toBe(required);
    expect(settings.seriesList).toEqual(seriesList);
  }
  globalThis.fetch = (async (_url) => new Response(null, { status: 503 })) as typeof fetch;
  expect((await loadWritePage(null, user)).requiresTurnstile).toBe(true);
  expect((await loadWritePage(null, null)).requiresTurnstile).toBe(false);
});

test('refreshing series can recover independently of the initial publish settings', async () => {
  const user = { id: 'author', username: 'writer' };
  const series = { id: 'new', name: '새 시리즈', url_slug: 'new' };
  globalThis.fetch = (async (_, init) => {
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes('is_trusted')) return Response.json({ errors: [{ message: 'auth error' }] });
    expect(query).toContain('seriesList(input: $input)');
    expect(variables).toEqual({ input: { username: user.username } });
    return Response.json({ data: { seriesList: [null, series] } });
  }) as typeof fetch;
  expect((await loadWritePage(null, user)).seriesList).toEqual([]);
  expect(await fetchWriteSeriesList(user.username)).toEqual([series]);
});

test('series refresh distinguishes an empty list from a failed lookup', async () => {
  for (const result of [{ data: { seriesList: null } }, { errors: [{ message: 'failed' }] }]) {
    globalThis.fetch = (async (_url) => Response.json(result)) as typeof fetch;
    await expect(fetchWriteSeriesList('writer')).rejects.toThrow();
  }
  globalThis.fetch = (async (_url) => Response.json({ data: { seriesList: [] } })) as typeof fetch;
  expect(await fetchWriteSeriesList('writer')).toEqual([]);
});

test('only public write and edit mutations forward the Turnstile token', async () => {
  for (const id of [null, 'existing']) {
    const operation = id ? 'editPost' : 'writePost';
    globalThis.fetch = (async (_, init) => {
      const { variables: { input } } = JSON.parse(String(init?.body));
      expect(input.token).toBe(input.is_temp || input.is_private ? null : 'challenge-token');
      return Response.json({ data: { [operation]: { id: id ?? 'new' } } });
    }) as typeof fetch;
    for (const [isTemp, isPrivate] of [[false, false], [true, false], [false, true]]) {
      await savePost({
        id, title: 'Title', body: '', tags: [], description: '', isPrivate, isTemp,
        urlSlug: 'title', thumbnail: null, seriesId: null, token: 'challenge-token',
      });
    }
  }
});

test('history is requested only for the signed-in author of the published post', async () => {
  const user = { id: 'author', username: 'writer' };
  const history = { title: 'saved', body: 'draft', created_at: '2026-02-02T12:00:00Z' };
  const post = { id: 'post', user, is_temp: false, updated_at: '2026-02-02T11:00:00Z' };
  let reads = 0;
  let fail = false;
  globalThis.fetch = (async (url, init) => {
    if (String(url).endsWith('/history/latest')) {
      reads++;
      expect(String(url)).toBe('https://v3.velog.io/api/posts/v3/post/history/latest');
      expect(init?.method).toBe('GET');
      if (fail) return new Response(null, { status: 404 });
      return Response.json(history);
    }
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes('ReadPostForEdit')) {
      expect(query).toContain('updated_at');
      expect(variables.input.id).toBeDefined();
      return Response.json({ data: { post } });
    }
    return Response.json({ data: { currentUser: user, seriesList: [] } });
  }) as typeof fetch;
  expect((await loadWritePage('post', null)).history).toBeNull();
  expect((await loadWritePage('post', { ...user, id: 'other' })).history).toBeNull();
  expect((await loadWritePage('other', user)).history).toBeNull();
  post.is_temp = true;
  expect((await loadWritePage('post', user)).history).toBeNull();
  expect(reads).toBe(0);
  post.is_temp = false;
  expect((await loadWritePage('post', user)).history).toEqual(history);
  fail = true;
  const result = await loadWritePage('post', user);
  expect(result.history).toBeNull();
  expect(result.post?.id).toBe('post');
  expect(reads).toBe(2);
});

test('published drafts are saved to history only and a missing result is a failure', async () => {
  let saved = true;
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe('https://v3.velog.io/api/posts/v3/post/history');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ title: 'title', body: 'body', is_markdown: true });
    return Response.json(saved ? { id: 'history' } : null, { status: 201 });
  }) as typeof fetch;
  await savePostHistory('post', 'title', 'body');
  saved = false;
  await expect(savePostHistory('post', 'title', 'body')).rejects.toThrow();
});
