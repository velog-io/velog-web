import { afterEach, expect, test } from 'bun:test';
import { loadWritePage, savePost, savePostHistory } from './writeApi';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('only a matching trusted author skips Turnstile in the publish settings', async () => {
  const user = { id: 'author', username: 'writer' };
  for (const [auth, required] of [
    [{ id: user.id, is_trusted: true }, false],
    [{ id: user.id, is_trusted: false }, true],
    [{ id: 'other', is_trusted: true }, true],
    [null, true],
  ] as const) {
    let query = '';
    globalThis.fetch = (async (_, init) => {
      query = JSON.parse(String(init?.body)).query;
      return Response.json({ data: { currentUser: auth } });
    }) as typeof fetch;
    const settings = await loadWritePage(null, user);
    expect(query).toContain('is_trusted');
    expect(query).not.toContain('seriesList');
    expect(query).not.toContain('$input');
    expect(settings.requiresTurnstile).toBe(required);
  }
  globalThis.fetch = (async (_url) => new Response(null, { status: 503 })) as typeof fetch;
  expect((await loadWritePage(null, user)).requiresTurnstile).toBe(true);
  expect((await loadWritePage(null, null)).requiresTurnstile).toBe(false);
});

test('editing keeps the selected series without loading any series pages', async () => {
  const user = { id: 'author', username: 'writer' };
  const series = { id: 'old', name: '오래된 시리즈' };
  const calls: string[] = [];
  globalThis.fetch = (async (url, init) => {
    calls.push(String(url));
    const { query } = JSON.parse(String(init?.body));
    if (query.includes('ReadPostForEdit')) {
      expect(query).toMatch(/series\s*\{\s*id\s+name/);
      return Response.json({ data: { post: { id: 'post', user, series, is_temp: true } } });
    }
    return Response.json({ errors: [{ message: 'auth error' }] });
  }) as typeof fetch;
  const result = await loadWritePage('post', user);
  expect(result.requiresTurnstile).toBe(true);
  expect(result.post?.series).toEqual(series);
  expect(calls).toEqual(['https://v3.velog.io/graphql', 'https://v3.velog.io/graphql']);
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
    return Response.json({ data: { currentUser: user } });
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
