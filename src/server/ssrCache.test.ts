import { describe, expect, test } from 'bun:test';
import {
  applySsrCache,
  hasSessionCookie,
  isSsrBypassPath,
  ssrCacheKey,
  type SsrCacheStore,
} from './ssrCache';

function memoryStore() {
  const values = new Map<string, { value: string; ttl: number }>();
  let gets = 0;
  let sets = 0;
  const store: SsrCacheStore = {
    async get(key) {
      gets += 1;
      return values.get(key)?.value ?? null;
    },
    async set(key, value, ttlSeconds) {
      sets += 1;
      values.set(key, { value, ttl: ttlSeconds });
    },
  };
  return {
    store,
    values,
    stats: () => ({ gets, sets }),
  };
}

function html(body: string, headers: HeadersInit = { 'Content-Type': 'text/html; charset=utf-8' }, status = 200) {
  return new Response(body, { status, headers });
}

describe('ssr cache key and eligibility', () => {
  test('sorts query parameters and keeps the pathname', () => {
    const left = ssrCacheKey(new URL('http://localhost/search?b=2&a=1&a=0'));
    const right = ssrCacheKey(new URL('http://localhost/search?a=0&a=1&b=2'));
    expect(left).toBe('ssr:/search?a=0&a=1&b=2');
    expect(right).toBe(left);
    expect(ssrCacheKey(new URL('http://localhost/'))).toBe('ssr:/');
  });

  test('session cookies and private routes bypass', () => {
    expect(hasSessionCookie(null)).toBe(false);
    expect(hasSessionCookie('theme=dark')).toBe(false);
    expect(hasSessionCookie('access_token=abc')).toBe(true);
    expect(hasSessionCookie('a=1; refresh_token=')).toBe(true);
    expect(hasSessionCookie('not_access_token=1')).toBe(false);
    for (const path of ['/write', '/write/1', '/saves', '/lists/liked', '/notifications', '/setting', '/post-stats/1', '/register', '/email-login', '/email-change', '/proxy/v3/graphql', '/api/trending-posts', '/assets/app.js', '/__challenge/verify', '/healthz', '/ads.txt']) {
      expect(isSsrBypassPath(path)).toBe(true);
    }
    expect(isSsrBypassPath('/@user/hello')).toBe(false);
    expect(isSsrBypassPath('/writers')).toBe(false);
  });
});

describe('applySsrCache', () => {
  test('MISS then HIT for anonymous HTML and serves HEAD without rewriting', async () => {
    const cache = memoryStore();
    let rendered = 0;
    const next = async () => {
      rendered += 1;
      return html('<p>public</p>');
    };
    const first = await applySsrCache(new Request('http://localhost/@user/hello?b=2&a=1'), next, { store: cache.store, env: {} });
    expect(first.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(await first.text()).toBe('<p>public</p>');
    expect(cache.stats().sets).toBe(1);
    expect(cache.values.get('ssr:/@user/hello?a=1&b=2')?.ttl).toBe(60);

    const second = await applySsrCache(new Request('http://localhost/@user/hello?a=1&b=2'), next, { store: cache.store, env: {} });
    expect(second.headers.get('X-Velog-Cache')).toBe('HIT');
    expect(second.headers.get('Content-Type')).toContain('text/html');
    expect(await second.text()).toBe('<p>public</p>');
    expect(rendered).toBe(1);

    const head = await applySsrCache(new Request('http://localhost/@user/hello?a=1&b=2', { method: 'HEAD' }), next, {
      store: cache.store,
      env: {},
    });
    expect(head.headers.get('X-Velog-Cache')).toBe('HIT');
    expect(await head.text()).toBe('');
    expect(rendered).toBe(1);
  });

  test('uses SSR_CACHE_TTL_SECONDS and skips the store when disabled or unconfigured', async () => {
    const cache = memoryStore();
    const next = async () => html('<p>x</p>');
    await applySsrCache(new Request('http://localhost/recent'), next, { store: cache.store, env: { SSR_CACHE_TTL_SECONDS: '15' } });
    expect(cache.values.get('ssr:/recent')?.ttl).toBe(15);
    const reads = cache.stats().gets;

    const disabled = await applySsrCache(new Request('http://localhost/recent'), next, {
      store: cache.store,
      env: { SSR_CACHE_ENABLED: 'false' },
    });
    expect(disabled.headers.get('X-Velog-Cache')).toBe('BYPASS');
    expect(cache.stats().gets).toBe(reads);

    let called = 0;
    const bypassed = await applySsrCache(new Request('http://localhost/recent'), async () => {
      called += 1;
      return html('<p>live</p>');
    }, { store: null, env: { SSR_CACHE_ENABLED: 'true' } });
    expect(bypassed.headers.get('X-Velog-Cache')).toBe('BYPASS');
    expect(called).toBe(1);
    expect(await bypassed.text()).toBe('<p>live</p>');
  });

  test('never stores or serves cache for session cookies, unsafe methods, or private routes', async () => {
    const cache = memoryStore();
    cache.values.set('ssr:/', { value: '<p>cached</p>', ttl: 60 });
    const cases = [
      new Request('http://localhost/', { headers: { cookie: 'refresh_token=secret' } }),
      new Request('http://localhost/', { method: 'POST' }),
      new Request('http://localhost/write'),
      new Request('http://localhost/api/trending-posts'),
    ];
    for (const request of cases) {
      const response = await applySsrCache(request, async () => html('<p>live</p>'), { store: cache.store, env: {} });
      expect(response.headers.get('X-Velog-Cache')).toBe('BYPASS');
      expect(await response.text()).toBe('<p>live</p>');
    }
    expect(cache.values.get('ssr:/')?.value).toBe('<p>cached</p>');
    expect(cache.stats().sets).toBe(0);
  });

  test('does not store non-200, non-html, Set-Cookie, or private responses', async () => {
    const cache = memoryStore();
    const responses = [
      new Response('missing', { status: 404, headers: { 'Content-Type': 'text/html' } }),
      new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      new Response('<p>private</p>', { status: 200, headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'access_token=abc' } }),
      new Response('<p>nostore</p>', { status: 200, headers: { 'Content-Type': 'text/html', 'Cache-Control': 'private, no-store' } }),
      new Response('<p>public-private</p>', { status: 200, headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, private' } }),
    ];
    for (const sample of responses) {
      const response = await applySsrCache(new Request('http://localhost/post'), async () => sample, { store: cache.store, env: {} });
      expect(response.headers.get('X-Velog-Cache')).toBe('MISS');
    }
    expect(cache.stats().sets).toBe(0);
  });

  test('HEAD does not poison the cache and store failures fail open', async () => {
    const cache = memoryStore();
    let calls = 0;
    const head = await applySsrCache(new Request('http://localhost/post', { method: 'HEAD' }), async () => {
      calls += 1;
      return html('<p>should-not-stick</p>');
    }, { store: cache.store, env: {} });
    expect(head.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(cache.stats().sets).toBe(0);

    const broken: SsrCacheStore = {
      async get() {
        throw new Error('redis down');
      },
      async set() {
        throw new Error('redis down');
      },
    };
    const response = await applySsrCache(new Request('http://localhost/post'), async () => {
      calls += 1;
      return html('<p>origin</p>');
    }, { store: broken, env: {} });
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(await response.text()).toBe('<p>origin</p>');
    expect(calls).toBe(2);
  });
});
