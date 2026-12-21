import { existsSync } from 'node:fs';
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
    expect(left).toBe('velog-web:development:ssr:v1:/search?a=1&a=0&b=2');
    expect(right).not.toBe(left);
    expect(ssrCacheKey(new URL('http://localhost/search?a=1&a=0&b=2'))).toBe(left);
    expect(ssrCacheKey(new URL('http://localhost/'))).toBe('velog-web:development:ssr:v1:/');
  });

  test('session cookies and private routes bypass', () => {
    expect(hasSessionCookie(null)).toBe(false);
    expect(hasSessionCookie('theme=dark')).toBe(false);
    expect(hasSessionCookie('access_token=abc')).toBe(true);
    expect(hasSessionCookie('a=1; refresh_token=')).toBe(true);
    expect(hasSessionCookie('not_access_token=1')).toBe(false);
    for (const path of ['/write', '/write/1', '/saves', '/lists/liked', '/notifications', '/setting', '/post-stats/1', '/stats', '/api/stats', '/register', '/email-login', '/email-change', '/unsubscribe', '/proxy/v3/graphql', '/api/trending-posts', '/assets/app.js', '/__challenge/verify', '/healthz', '/ads.txt', '/robots.txt', '/llms.txt', '/@a/b.md']) {
      expect(isSsrBypassPath(path)).toBe(true);
    }
    expect(isSsrBypassPath('/@user/hello')).toBe(false);
    expect(isSsrBypassPath('/writers')).toBe(false);
  });
});

describe('applySsrCache', () => {
  test('session HTML always bypasses shared storage and the browser cache', async () => {
    const cache = memoryStore();
    const url = 'http://localhost/@user/post';
    const guest = () => applySsrCache(new Request(url), async () => html('anonymous'), { store: cache.store });
    expect(await (await guest()).text()).toBe('anonymous');
    for (const cookie of ['access_token=owner', 'refresh_token=reader']) {
      const request = new Request(url, { headers: { cookie } });
      const page = await applySsrCache(request, async () => html('personalized'), { store: cache.store });
      expect(page.headers.get('cache-control')).toBe('private, no-store');
      expect(page.headers.get('x-velog-cache')).toBe('BYPASS');
      expect(await page.text()).toBe('personalized');
    }
    expect(cache.stats()).toEqual({ gets: 1, sets: 1 });
    expect(await (await guest()).text()).toBe('anonymous');
  });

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
    expect(cache.values.get('velog-web:development:ssr:v1:/@user/hello?a=1&b=2')?.ttl).toBe(60);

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
    const miss = await applySsrCache(new Request('http://localhost/recent'), next, { store: cache.store, env: { SSR_CACHE_TTL_SECONDS: '15' } });
    await miss.text();
    expect(cache.values.get('velog-web:development:ssr:v1:/recent')?.ttl).toBe(15);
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
    cache.values.set('velog-web:development:ssr:v1:/', { value: '<p>cached</p>', ttl: 60 });
    const cases = [
      new Request('http://localhost/', { headers: { cookie: 'refresh_token=secret' } }),
      new Request('http://localhost/', { method: 'POST' }),
      new Request('http://localhost/', { headers: { Authorization: 'Bearer private' } }),
      new Request('http://localhost/write'),
      new Request('http://localhost/api/trending-posts'),
    ];
    for (const request of cases) {
      const response = await applySsrCache(request, async () => html('<p>live</p>'), { store: cache.store, env: {} });
      expect(response.headers.get('X-Velog-Cache')).toBe('BYPASS');
      expect(await response.text()).toBe('<p>live</p>');
    }
    expect(cache.values.get('velog-web:development:ssr:v1:/')?.value).toBe('<p>cached</p>');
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
      await response.text();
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
    expect(head.body).toBeNull();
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

test('HIT replays invariant headers and exact bytes in an isolated namespace', async () => {
  const cache = memoryStore();
  const request = new Request('https://example.com/recent');
  const env = { SSR_CACHE_NAMESPACE: 'canary' };
  const headers = {
    'Content-Type': 'text/html; charset=UTF-8', 'Content-Language': 'ko',
    ETag: '"v1"', 'Last-Modified': 'Wed, 21 Oct 2015 07:28:00 GMT', Link: '</style.css>; rel=preload; as=style',
    'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-site',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Content-Security-Policy': "default-src 'self'", 'X-Frame-Options': 'DENY',
    'Cache-Control': 'public, max-age=40, s-maxage=15', Vary: 'Accept-Encoding',
  };
  const render = () => applySsrCache(request, async () => html('안녕', headers), { env, store: cache.store });
  cache.values.set('ssr:/recent', { value: 'legacy', ttl: 60 });
  expect(await (await render()).text()).toBe('안녕');
  expect(cache.values.get('velog-web:canary:ssr:v1:/recent')?.ttl).toBe(15);
  const hit = await render();
  expect(hit.headers.get('X-Velog-Cache')).toBe('HIT');
  for (const [name, value] of Object.entries(headers)) expect(hit.headers.get(name)).toBe(value);
  expect(hit.headers.get('Content-Length')).toBe('6');
  expect(await hit.text()).toBe('안녕');
  expect(ssrCacheKey(new URL(request.url), { NODE_ENV: 'production' })).toContain(':production:');
});

test('skips revalidation, unsafe variants and per-request metadata, caps origin freshness', async () => {
  for (const [name, value] of [
    ['cache-control', 'No-Cache'], ['cache-control', 'max-age=0'], ['cache-control', 's-maxage="0"'],
    ['authorization', 'Bearer private'], ['www-authenticate', 'Basic'], ['x-ratelimit-remaining', '42'],
    ['content-security-policy-report-only', "script-src 'nonce-secret'"],
    ['vary', '*'], ['vary', 'Cookie'], ['vary', 'Accept-Encoding, Accept-Language'],
    ['content-security-policy', "script-src 'nonce-123'"], ['x-request-id', 'unique'],
  ]) {
    const cache = memoryStore();
    const response = await applySsrCache(new Request('https://example.com/'), async () =>
      html('live', { 'Content-Type': 'text/html', [name]: value }), { store: cache.store, env: {} });
    expect(await response.text()).toBe('live');
    expect(cache.stats().sets).toBe(0);
  }
  const cache = memoryStore();
  const response = await applySsrCache(new Request('https://example.com/'), async () =>
    html('live', { 'Content-Type': 'text/html', 'cache-control': 'max-age=12' }), { store: cache.store, env: {} });
  await response.text();
  expect([...cache.values.values()][0].ttl).toBe(12);
});

test('streams the first byte before EOF and finishes before Redis writes resolve', async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  let finish!: () => void;
  let writing = false;
  const stream = new ReadableStream<Uint8Array>({ start(c) { source = c; c.enqueue(Buffer.from('a')); } });
  const response = await applySsrCache(new Request('https://example.com'), async () =>
    new Response(stream, { headers: { 'content-type': 'text/html' } }), {
      env: {}, store: { get: async () => null, set: async () => {
        writing = true;
        await new Promise<void>(resolve => { finish = resolve; });
      } },
    });
  const reader = response.body!.getReader();
  expect((await reader.read()).value?.[0]).toBe(97);
  expect(writing).toBe(false);
  source.close();
  expect((await reader.read()).done).toBe(true);
  expect(writing).toBe(true);
  finish();
});

test('oversize, interrupted and cancelled streams never publish partial entries', async () => {
  const cache = memoryStore();
  const render = (body: BodyInit) => applySsrCache(new Request('https://example.com/'), async () =>
    new Response(body, { headers: { 'content-type': 'text/html' } }), { store: cache.store, env: {} });
  const large = '한'.repeat(400000);
  expect(await (await render(large)).text()).toBe(large);
  for (const cancel of [true, false]) {
    let source!: ReadableStreamDefaultController<Uint8Array>;
    const response = await render(new ReadableStream({ start(c) { source = c; c.enqueue(Buffer.from('a')); } }));
    const reader = response.body!.getReader();
    await reader.read();
    if (cancel) await reader.cancel();
    else {
      source.error(new Error('interrupted'));
      await expect(reader.read()).rejects.toThrow('interrupted');
    }
  }
  expect(cache.stats().sets).toBe(0);
});

test('request revalidation bypasses the cache and malformed or expired entries are misses', async () => {
  const cache = memoryStore();
  const url = new URL('https://example.com/');
  const render = (headers?: HeadersInit) => applySsrCache(new Request(url, { headers }),
    async () => html('fresh'), { env: {}, store: cache.store });
  await (await render()).text();
  for (const directive of ['no-cache', 'max-age=0']) {
    expect((await render({ 'cache-control': directive })).headers.get('x-velog-cache')).toBe('BYPASS');
  }
  const key = ssrCacheKey(url);
  const entry = JSON.parse(cache.values.get(key)!.value);
  for (const value of ['legacy', JSON.stringify({ ...entry, created: Date.now() - 61000 })]) {
    cache.values.set(key, { ttl: 60, value });
    const response = await render();
    expect(response.headers.get('x-velog-cache')).toBe('MISS');
    expect(await response.text()).toBe('fresh');
  }
});

test('known oversized GET bypasses on a cold cache without replacing the response or stream', async () => {
  const cache = memoryStore();
  const bytes = Buffer.alloc(1024 * 1024 + 1, 65);
  const origin = new Response(bytes, { headers: {
    'Content-Type': 'text/html', 'Content-Length': String(bytes.length),
  } });
  const body = origin.body;
  const response = await applySsrCache(new Request('https://example.com/'), async () => origin, { store: cache.store, env: {} });
  expect(response).toBe(origin);
  expect(response.body).toBe(body);
  expect(response.headers.get('X-Velog-Cache')).toBe('BYPASS');
  expect(response.headers.get('Content-Length')).toBe(String(bytes.length));
  expect(Buffer.from(await response.arrayBuffer()).equals(bytes)).toBe(true);
  expect(cache.stats()).toEqual({ gets: 1, sets: 0 });
});

test('MISS retains known length and forwards chunks after crossing the cap without a length', async () => {
  for (const known of [true, false]) {
    const cache = memoryStore();
    const chunks = [Buffer.alloc(known ? 5 : 1024 * 1024, 65), Buffer.from('b'), Buffer.from('end')];
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    const headers = new Headers({ 'Content-Type': 'text/html' });
    if (known) headers.set('Content-Length', '9');
    const response = await applySsrCache(new Request('https://example.com/'), async () =>
      new Response(stream, { headers }), { store: cache.store, env: {} });
    expect(response.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(response.headers.get('Content-Length')).toBe(known ? '9' : null);
    expect(Buffer.from(await response.arrayBuffer()).equals(Buffer.concat(chunks))).toBe(true);
    expect(cache.stats().sets).toBe(known ? 1 : 0);
  }
});

test('built /search headers cache with or without runtime framing', async () => {
  for (const framed of [false, true]) {
    const cache = memoryStore();
    const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
    if (framed) {
      headers.set('Date', 'Wed, 21 Oct 2015 07:28:00 GMT');
      headers.set('Transfer-Encoding', 'chunked');
    }
    const render = () => applySsrCache(new Request('https://example.com/search'), async () =>
      html('<p>search</p>', headers), { store: cache.store, env: {} });
    const miss = await render();
    expect(miss.headers.get('X-Velog-Cache')).toBe('MISS');
    for (const [name, value] of headers) expect(miss.headers.get(name)).toBe(value);
    expect(await miss.text()).toBe('<p>search</p>');
    const hit = await render();
    expect(hit.headers.get('X-Velog-Cache')).toBe('HIT');
    expect(hit.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(hit.headers.has('Date')).toBe(false);
    expect(hit.headers.has('Transfer-Encoding')).toBe(false);
    expect(await hit.text()).toBe('<p>search</p>');
  }
});

const serverEntry = import.meta.dir + '/../../dist/server/server.js';
test.skipIf(!existsSync(serverEntry))('built TanStack /search HTML round-trips through the SSR cache', async () => {
  const { default: handler } = await import(serverEntry);
  const cache = memoryStore();
  const request = new Request('http://localhost/search');
  const render = () => applySsrCache(request, () => handler.fetch(request), { store: cache.store, env: {} });
  const miss = await render();
  expect(miss.status).toBe(200);
  expect(miss.headers.get('X-Velog-Cache')).toBe('MISS');
  const body = await miss.text();
  expect(body).toContain('<html');
  const hit = await render();
  expect(hit.headers.get('X-Velog-Cache')).toBe('HIT');
  expect(hit.headers.get('Content-Type')).toBe(miss.headers.get('Content-Type'));
  expect(await hit.text()).toBe(body);
});

test('Markdown requests bypass HTML cache reads and writes', async () => {
  const cache = memoryStore();
  for (const suffix of ['', '.md']) {
    const request = new Request('https://velog.io/@user/post' + suffix, {
      headers: { accept: suffix ? '*/*' : 'text/markdown' },
    });
    const res = await applySsrCache(request, async () => html('fallback'), { store: cache.store });
    expect(res.headers.get('X-Velog-Cache')).toBe('BYPASS');
    await res.text();
  }
  expect(cache.stats()).toEqual({ gets: 0, sets: 0 });
});
