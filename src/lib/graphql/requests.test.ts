import { afterEach, expect, test } from 'bun:test';
import { createServerEntry, getResponseHeaders } from '@tanstack/react-start/server';
import { logoutSession } from '@/components/common/Header';
import { submitComment } from '@/features/post/PostComments';
import { recordPostView } from '@/features/post/recordPostView';
import { savePost } from '@/features/write/writeApi';
import { getSocialProfile } from '@/lib/api/auth';
import { requestViewer, viewerForPublicCache } from '@/server/requestViewer';
import { getPostBySlug, setPostLiked } from './post';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) =>
    handler(String(url), init)) as typeof fetch;
}

test('SSR propagates only approved cookies in the current Start request', async () => {
  mockFetch((url, init) => {
    const owner = new Headers(init?.headers).get('cookie')?.split('=')[1];
    const name = url.includes('graphql') ? 'access_token' : 'refresh_token';
    const headers = new Headers();
    headers.append('Set-Cookie', name + '=' + owner + '; Domain=.velog.io; Secure; HttpOnly; Path=/');
    headers.append('Set-Cookie', 'other=unsafe');
    return Response.json({ data: { post: null } }, { headers });
  });
  const app = createServerEntry({
    async fetch(req) {
      const cookie = req.headers.get('cookie')!;
      await getPostBySlug('name', 'slug', cookie);
      await getSocialProfile(cookie);
      return Response.json(getResponseHeaders().getSetCookie());
    },
  });
  await Promise.all(['alice', 'bob'].map(async (owner) => {
    const res = await app.fetch(new Request('https://example.org/', { headers: { Cookie: 'id=' + owner } }));
    expect(await res.json()).toEqual([
      'access_token=' + owner + '; Secure; HttpOnly; Path=/',
      'refresh_token=' + owner + '; Secure; HttpOnly; Path=/',
    ]);
  }));
});

test('only an explicit null post indicates absence', async () => {
  mockFetch(() => Response.json({ data: { post: null } }));
  expect(await getPostBySlug('user', 'missing')).toBeNull();
  for (const response of [
    () => { throw new Error('offline'); },
    () => new Response(null, { status: 500 }),
    () => Response.json({ data: { post: null }, errors: [{ message: 'forbidden' }] }),
    () => Response.json({ data: {} }),
  ]) {
    mockFetch(response);
    await expect(getPostBySlug('user', 'slug')).rejects.toThrow();
  }
});

test('each view sends only one analytics request with the encoded path and referrer', async () => {
  for (const [pathname, referrer] of [
    ['/%40name/%ED%95%9C%2520', 'https://example.com/article'],
    ['/@name/%ED%95%9C%2520', ''],
  ] as const) {
    const calls: { url: string; init?: RequestInit }[] = [];
    mockFetch((url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 204 });
    });
    await recordPostView(pathname, referrer);
    expect(calls).toHaveLength(1);
    const [{ url, init: analytics }] = calls;
    expect(url).toBe('https://analytics.velog.io/v1/views');
    expect(analytics).toMatchObject({ method: 'POST', credentials: 'include', keepalive: true });
    expect(new Headers(analytics?.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(analytics?.body))).toEqual({
      path: '/@name/%ED%95%9C%2520', referrer: referrer || null,
    });
  }
});

test('recording a view tolerates analytics network failures', async () => {
  mockFetch(() => { throw new Error('offline'); });
  await expect(recordPostView('/@name/slug', '')).resolves.toBeUndefined();
});

test('like and unlike use v3 postId inputs and return the server like state', async () => {
  for (const liked of [true, false]) {
    const operation = liked ? 'likePost' : 'unlikePost';
    const inputType = liked ? 'LikePostInput' : 'UnlikePostInput';
    const likes = liked ? 12 : 0;
    mockFetch((url, init) => {
      expect(url).toBe('https://v3.velog.io/graphql');
      const { query, variables } = JSON.parse(String(init?.body));
      expect(query).toContain(`($input: ${inputType}!)`);
      expect(query).toContain(operation + '(input: $input)');
      expect(query).toContain('is_liked');
      expect(variables).toEqual({ input: { postId: 'post-1' } });
      return Response.json({ data: { [operation]: { id: 'post-1', is_liked: liked, likes } } });
    });
    expect(await setPostLiked('post-1', liked)).toEqual({ liked, likes });
  }
});

test('like failures and incomplete results reject so the button can roll back', async () => {
  for (const response of [
    { errors: [{ message: 'Not logged in' }] },
    { data: { likePost: null } },
    { data: { likePost: { id: 'post-1', is_liked: null, likes: 4 } } },
  ]) {
    mockFetch(() => Response.json(response));
    await expect(setPostLiked('post-1', true)).rejects.toThrow();
  }
});

test('write and edit submit the custom description as metadata', async () => {
  for (const id of [null, 'existing']) {
    const operation = id ? 'editPost' : 'writePost';
    mockFetch((url, init) => {
      expect(url).toBe('https://v3.velog.io/graphql');
      const { query, variables } = JSON.parse(String(init?.body));
      expect(query).toContain(operation + '(input: $input)');
      expect(query).toContain(id ? 'EditPostInput!' : 'WritePostInput!');
      expect(variables.input.id).toBe(id ?? undefined);
      expect(variables.input.meta).toEqual({ short_description: 'custom' });
      return Response.json({ data: { [operation]: { id: id ?? 'new' } } });
    });
    const saved = await savePost({
      id, title: 'Title', body: 'body', tags: [], description: 'custom', isPrivate: false,
      isTemp: false, urlSlug: 'title', thumbnail: null, seriesId: null,
    });
    expect(saved.id).toBe(id ?? 'new');
  }
});

test('null write and edit results are failures, including for drafts', async () => {
  for (const id of [null, 'existing']) {
    mockFetch(() => Response.json({ data: { [id ? 'editPost' : 'writePost']: null } }));
    for (const isTemp of [true, false]) {
      await expect(savePost({
        id, title: 'Title', body: 'body', tags: [], description: '', isPrivate: false,
        isTemp, urlSlug: 'title', thumbnail: null, seriesId: null,
      })).rejects.toThrow('저장 결과를 확인하지 못했습니다');
    }
  }
});

test('real comment IDs are used for replies and failure rejects publication', async () => {
  mockFetch((url, init) => {
    expect(url).toBe('https://v3.velog.io/api/comments/v3');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body));
    expect(body.post_id).toBe('post');
    return Response.json({ id: body.comment_id === 'server' ? 'child' : 'server' }, { status: 201 });
  });
  const parent = await submitComment('post', 'hello', null, 0);
  expect(parent.id).toBe('server');
  expect((await submitComment('post', 'reply', parent.id, 1)).id).toBe('child');
  mockFetch(() => Response.json({}));
  await expect(submitComment('post', 'hello', null, 0)).rejects.toThrow();
});

test('logout requires a successful API result and confirmed session invalidation', async () => {
  mockFetch(() => { throw new Error('offline'); });
  expect(await logoutSession()).toBe(false);
  for (const logout of [false, true]) {
    for (const currentUser of [null, { id: 'me' }]) {
      const urls: string[] = [];
      mockFetch((url) => {
        urls.push(url);
        if (url.endsWith('/logout')) return new Response(null, { status: logout ? 204 : 500 });
        return Response.json({ data: { currentUser } });
      });
      expect(await logoutSession()).toBe(logout && !currentUser);
      expect(urls).toEqual([
        'https://v3.velog.io/api/auth/v3/logout',
        ...(logout ? ['https://v3.velog.io/graphql'] : []),
      ]);
    }
  }
});

test('SSR skips guests and shares only a minimal viewer within a single request', async () => {
  const calls: string[] = [];
  mockFetch((_, init) => {
    const cookie = new Headers(init?.headers).get('cookie')!;
    calls.push(cookie);
    const id = cookie.split('=')[1];
    return Response.json({ data: { currentUser: { id, username: id, email: 'private', profile: { thumbnail: null } } } });
  });
  const request = (cookie: string) => new Request('http://localhost/', { headers: { cookie } });
  const guest = request('theme=dark');
  expect(await requestViewer(guest)).toBeNull();
  expect(calls).toHaveLength(0);
  const a = request('access_token=a');
  const b = request('refresh_token=b');
  expect(viewerForPublicCache(a)).toBeUndefined();
  const [first, repeated, other] = await Promise.all([requestViewer(a), requestViewer(a), requestViewer(b)]);
  expect(first).toEqual({ id: 'a', username: 'a', profile: { thumbnail: null } });
  expect(repeated).toBe(first);
  expect(await viewerForPublicCache(a)).toBe(first);
  expect(other?.id).toBe('b');
  expect(calls).toEqual(['access_token=a', 'refresh_token=b']);
});
