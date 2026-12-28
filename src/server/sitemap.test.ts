import { expect, mock, test } from 'bun:test';
import { handleRequest } from '../../server';
import { proxySitemap } from './sitemap';

const moderator = 'https://cache.velcdn.com/sitemap/';
const r2 = 'https://ops-storage.velcdn.com/sitemap/';
const midnight = Date.parse('2026-12-31T15:00:00Z'); // 2027-01-01 00:00 KST
const today = 'posts-2027-01-01.xml';
const yesterday = 'posts-2026-12-31.xml';
const ssr = { fetch: async () => { throw Error('Unexpected SSR'); } };

function request(path: string, method = 'GET') {
  return new Request('https://velog.io/sitemap/' + path, {
    method, headers: { 'User-Agent': 'crawler', Cookie: 'secret', Authorization: 'secret', 'Accept-Encoding': 'gzip' },
  });
}

for (const method of ['GET', 'HEAD']) {
  test(`sitemap ${method} selects the origin and cache lifetime and sends only the user agent`, async () => {
    for (const [path, base, ttl] of [
      ['sitemap.xml', moderator, 3600], ['general.xml', moderator, 3600],
      ['posts-recent.xml', moderator, 3600], ['posts-past.xml', moderator, 3600],
      ['posts/1.xml', moderator, 3600], ['posts-7days.xml', moderator, 300],
      [today, moderator, 300], [yesterday, r2, 86400], ['posts-2024-02-29.xml', r2, 86400],
      ['posts-2026-4Q.xml', r2, 300], ['posts-2027-1Q.xml', r2, 300],
    ] as const) {
      const fetchImpl = mock(async (_url: unknown, _init?: RequestInit) => new Response('<xml/>', {
        headers: { 'Set-Cookie': 'secret', 'Cache-Control': 'private' },
      }));
      const response = await handleRequest(request(path + '?ignored=true', method), false, ssr, {
        env: {}, sitemap: { fetchImpl, now: () => midnight },
      });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const [url, init] = fetchImpl.mock.calls[0];
      expect(url).toBe(base + path);
      expect(init?.method).toBe(method);
      expect(init?.headers).toEqual({ 'User-Agent': 'crawler' });
      expect(init?.redirect).toBe('error');
      expect(response.status).toBe(200);
      expect(response.headers.has('set-cookie')).toBe(false);
      expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
      expect(response.headers.get('cache-control')).toBe(`public, max-age=${ttl}, s-maxage=${ttl}`);
      if (method === 'HEAD') expect(response.body).toBeNull();
      else expect(await response.text()).toBe('<xml/>');
    }
  });

  test(`sitemap ${method} only retries yesterday's R2 404 during the KST upload grace period`, async () => {
    for (const [offset, expected] of [
      [-1, [moderator]], [0, [r2, moderator]], [899_999, [r2, moderator]], [900_000, [r2]],
    ] as const) {
      const urls: string[] = [];
      const response = await proxySitemap(request(yesterday, method), yesterday, async (url, init) => {
        urls.push(init?.method + ' ' + url);
        if (String(url).startsWith(r2)) return new Response('missing', { status: 404 });
        return new Response('live');
      }, midnight + offset);
      expect(urls).toEqual(expected.map(base => method + ' ' + base + yesterday));
      expect(response.status).toBe(offset === 900_000 ? 404 : 200);
      if (offset >= 0) expect(response.headers.get('cache-control')).toBe('no-store');
      if (method === 'HEAD') expect(response.body).toBeNull();
      else if (response.ok) expect(await response.text()).toBe('live');
    }
  });
}

test('public XML skips bot checks and IP bans while ordinary pages remain protected', async () => {
  const check = mock(async () => ({ count: 1000, resetAt: 100, blocked: true, retryAfter: 60 }));
  const lookupCountry = mock(() => 'US');
  const options = {
    env: {
      TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_SECRET: 'secret', TURNSTILE_GATE_SECRET_KEY: 'key',
      TURNSTILE_GATE_SITE_KEY: 'site', TURNSTILE_GATE_COUNTRIES: '*', RATE_LIMIT_ENABLED: 'true',
      RATE_LIMIT_TRUSTED_HOPS: '1', TURNSTILE_GATE_TRUSTED_HOPS: '1',
    },
    rateLimit: { store: { check } }, turnstile: { lookupCountry },
    sitemap: { fetchImpl: async () => new Response('<xml/>'), now: () => midnight },
  };
  const get = (path: string, method = 'GET') => handleRequest(new Request('https://velog.io' + path, {
    method, headers: { 'X-Forwarded-For': '192.0.2.10', 'User-Agent': 'unknown-bot' },
  }), false, ssr, options);
  for (const path of ['/sitemap/general.xml', '/sitemap/posts-2026-4Q.xml', '/sitemap/' + today]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get(path, method);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    }
  }
  expect(check).not.toHaveBeenCalled();
  expect(lookupCountry).not.toHaveBeenCalled();
  expect((await get('/')).status).toBe(429);
  expect(check).toHaveBeenCalledTimes(1);
});

test('never revives filtered dates, retries quarters or follows upstream redirects', async () => {
  for (const [path, status, expected] of [
    ['posts-2026-12-30.xml', 404, 404], ['posts-2026-4Q.xml', 404, 404],
    [yesterday, 503, 503], [yesterday, 500, 500], [yesterday, 302, 502],
  ] as const) {
    const fetchImpl = mock(async (_url: unknown) => new Response('private upstream error', {
      status, headers: { Location: 'https://example.org/' },
    }));
    const response = await proxySitemap(request(path), path, fetchImpl, midnight);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(r2 + path);
    expect(response.status).toBe(expected);
    expect(response.headers.has('location')).toBe(false);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('');
  }
  const failed = await proxySitemap(request(yesterday), yesterday, async () => { throw Error('offline'); }, midnight);
  expect(failed.status).toBe(502);
  expect(failed.headers.get('cache-control')).toBe('no-store');
});

test('invalid dates, quarters, arbitrary URLs, traversal and unsupported methods never reach an origin', async () => {
  const fetchImpl = mock(async () => new Response('unexpected'));
  for (const path of [
    '', '../x', 'posts/../general.xml', '%2e%2e/x', '..\\x', '/general.xml', 'other.xml', 'posts/general.xml',
    'https://evil.test/x.xml', '//evil.test/x.xml', 'general.xml?url=x', 'general.xml#x', 'general.xml\n',
    'posts-2026-0Q.xml', 'posts-2026-5Q.xml', 'posts-2026-04Q.xml', 'posts-2026-02-29.xml',
    'posts-2026-11-31.xml', 'posts-2026-00-01.xml', 'posts-2026-13-01.xml', 'posts-2026-12-00.xml',
    'posts-2026-1-01.xml', 'posts-2027-01-02.xml',
  ]) {
    const res = await proxySitemap(request('general.xml'), path, fetchImpl, midnight);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  }
  for (const path of ['%67eneral.xml', 'posts%2F1.xml', '%2e%2e%2fgeneral.xml', 'posts%5C1.xml', '%252e%252e/x']) {
    expect((await handleRequest(request(path), false, ssr, { env: {}, sitemap: { fetchImpl } })).status).toBe(404);
  }
  const res = await proxySitemap(request(today, 'POST'), today, fetchImpl, midnight);
  expect(res.status).toBe(405);
  expect(res.headers.get('allow')).toBe('GET, HEAD');
  expect(fetchImpl).not.toHaveBeenCalled();
});

test('GET streams the upstream XML even when the client accepts compression', async () => {
  const xml = '<urlset>' + ' '.repeat(4096) + '</urlset>';
  const upstream = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(xml));
      controller.close();
    },
  }));
  const response = await handleRequest(request(yesterday), false, ssr, {
    env: {}, sitemap: { fetchImpl: async () => upstream, now: () => midnight },
  });
  expect(response.body).toBe(upstream.body);
  expect(await response.text()).toBe(xml);
});
