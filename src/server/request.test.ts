import { describe, expect, test } from 'bun:test';
import { DEMO_POST } from '../lib/graphql/demoPost';
import { handleRequest, serverConfig, productionOptions } from '../../server';
import { createMemoryRateLimitStore } from './rateLimit';
import type { SsrCacheStore } from './ssrCache';
import { PASS_COOKIE_NAME, signPassCookie, userAgentFingerprint } from './turnstileGate';

function direct(path: string, init?: RequestInit, ip = '127.0.0.1') {
  return Object.assign(new Request('http://localhost' + path, init), { ip });
}

test('proxy mode defaults to loopback and honors explicit HOST', () => {
  expect(serverConfig({}).hostname).toBe('0.0.0.0');
  expect(serverConfig({ VELOG_LOCAL_PROXY: '1' }).hostname).toBe('127.0.0.1');
  expect(serverConfig({ VELOG_LOCAL_PROXY: '1', HOST: 'localhost' }).hostname).toBe('localhost');
});

test('bad URL escapes and disabled proxy requests stop before SSR', async () => {
  const ssr = { fetch: async () => new Response('unexpected') };
  for (const [path, status] of [['/%zz', 400], ['/proxy/v3/graphql', 404], ['/proxy/unknown', 404]] as const) {
    const response = await handleRequest(new Request('http://localhost' + path), false, ssr);
    expect(response.status).toBe(status);
  }
});

function memoryCache() {
  const values = new Map<string, string>();
  let gets = 0;
  let sets = 0;
  const store: SsrCacheStore = {
    async get(key) {
      gets += 1;
      const value = values.get(key);
      return value === undefined ? null : value;
    },
    async set(key, value) {
      sets += 1;
      values.set(key, value);
    },
  };
  return { store, values, stats: () => ({ gets, sets }) };
}

describe('request pipeline order', () => {
  test('health, ads, static files, and a disabled proxy never reach SSR', async () => {
    let calls = 0;
    const ssr = { fetch: async () => {
      calls += 1;
      return new Response('unexpected');
    } };
    for (const method of ['GET', 'HEAD']) {
      const health = await handleRequest(direct('/healthz', {
        method, headers: { 'Accept-Encoding': 'br' },
      }), false, ssr);
      expect(health.status).toBe(200);
      expect(health.headers.get('Cache-Control')).toBe('no-store');
      expect(health.headers.get('Content-Encoding')).toBeNull();
      expect(health.headers.get('Vary')).toBeNull();
      expect(health.headers.get('X-Velog-Cache')).toBeNull();
      if (method === 'HEAD') expect(health.body).toBeNull();
      else expect(await health.json()).toEqual({ ok: true });
    }

    const ads = await handleRequest(new Request('http://localhost/ads.txt'), false, ssr);
    expect(ads.status).toBe(200);
    expect(await ads.text()).toBe('Sample.com, pub-5574866530496701, DIRECT, f08c47fec0942fa0');

    const icon = await handleRequest(new Request('http://localhost/favicon.ico'), false, ssr);
    expect(icon.status).toBe(200);
    expect(icon.headers.get('Content-Type')).toContain('image/x-icon');
    expect((await icon.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const headIcon = await handleRequest(new Request('http://localhost/favicon.ico', { method: 'HEAD' }), false, ssr);
    expect(headIcon.status).toBe(200);
    expect(await headIcon.text()).toBe('');

    const proxy = await handleRequest(new Request('http://localhost/proxy/unknown'), true, ssr);
    expect(proxy.status).toBe(404);
    expect(calls).toBe(0);
  });

  test('turnstile runs before the SSR cache and rate limit runs before SSR', async () => {
    const cache = memoryCache();
    cache.values.set('velog-web:development:ssr:v1:/@user/hello', '<p>SECRET_POST_BODY</p>');
    let calls = 0;
    const ssr = { fetch: async () => {
      calls += 1;
      return new Response('<p>SECRET_POST_BODY</p>', { headers: { 'Content-Type': 'text/html' } });
    } };
    const env = {
      TURNSTILE_GATE_MODE: 'enforce',
      TURNSTILE_GATE_SECRET: 'gate-secret',
      TURNSTILE_SECRET_KEY: 'ts-secret',
      TURNSTILE_SITE_KEY: 'site-key',
      TURNSTILE_GATE_COUNTRIES: 'XA',
      RATE_LIMIT_ENABLED: 'false',
    };
    const blocked = await handleRequest(new Request('http://localhost/@user/hello', {
      headers: { 'cf-ipcountry': 'XA' },
    }), false, ssr, { env, ssrCache: { store: cache.store } });
    expect(blocked.status).toBe(403);
    expect(await blocked.text()).not.toContain('SECRET_POST_BODY');
    expect(blocked.headers.get('X-Velog-Cache')).toBeNull();
    expect(cache.stats().gets).toBe(0);
    expect(calls).toBe(0);

    const limited = await handleRequest(direct('/recent'), false, ssr, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(limited.status).toBe(200);
    expect(limited.headers.get('X-RateLimit-Limit')).toBe('1');
    expect(limited.headers.get('X-Velog-Cache')).toBe('MISS');
    await limited.text();
    const again = await handleRequest(direct('/recent'), false, ssr, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(again.status).toBe(200);

    const shared = createMemoryRateLimitStore();
    const rateEnv = { RATE_LIMIT_ENABLED: 'on', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' };
    const first = await handleRequest(direct('/search'), false, ssr, {
      env: rateEnv,
      rateLimit: { store: shared, now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('X-RateLimit-Remaining')).toBe('0');
    const second = await handleRequest(direct('/search'), false, ssr, {
      env: rateEnv,
      rateLimit: { store: shared, now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(second.status).toBe(429);
    expect(second.headers.get('Retry-After')).toBe('60');
    expect(second.headers.get('X-Velog-Cache')).toBeNull();
    expect(calls).toBe(2);
  });

  test('anonymous HTML is cached and a session cookie bypasses that entry', async () => {
    const cache = memoryCache();
    let calls = 0;
    const ssr = { fetch: async () => {
      calls += 1;
      return new Response(`<p>render-${calls}</p>`, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    } };
    const options = { env: {}, ssrCache: { store: cache.store } };
    const miss = await handleRequest(new Request('http://localhost/recent?b=2&a=1'), false, ssr, options);
    expect(miss.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(await miss.text()).toBe('<p>render-1</p>');
    const hit = await handleRequest(new Request('http://localhost/recent?a=1&b=2'), false, ssr, options);
    expect(hit.headers.get('X-Velog-Cache')).toBe('HIT');
    expect(await hit.text()).toBe('<p>render-1</p>');

    const authed = await handleRequest(new Request('http://localhost/recent?a=1&b=2', {
      headers: { cookie: 'access_token=secret' },
    }), false, ssr, options);
    expect(authed.headers.get('X-Velog-Cache')).toBe('BYPASS');
    expect(await authed.text()).toBe('<p>render-2</p>');
    expect(cache.stats().sets).toBe(1);

    const personalized = { fetch: async () => new Response('<p>private</p>', {
      status: 200,
      headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'access_token=new' },
    }) };
    const stamped = await handleRequest(direct('/trending'), false, personalized, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '10' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(stamped.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(stamped.headers.get('Set-Cookie')).toContain('access_token=new');
    expect(stamped.headers.get('X-RateLimit-Limit')).toBe('10');
    expect(cache.values.has('velog-web:development:ssr:v1:/trending')).toBe(false);

    const pass = signPassCookie({
      exp: 2_000_000_000,
      ip: '0.0.0.0/24',
      ua: userAgentFingerprint(null),
    }, 'gate-secret');
    let rendered = 0;
    const gated = await handleRequest(new Request('http://localhost/@user/hello', {
      headers: { 'cf-ipcountry': 'XA', cookie: `${PASS_COOKIE_NAME}=${pass}` },
    }), false, {
      fetch: async () => {
        rendered += 1;
        return new Response('<article>post</article>', { headers: { 'Content-Type': 'text/html' } });
      },
    }, {
      env: {
        TURNSTILE_GATE_MODE: 'enforce',
        TURNSTILE_GATE_SECRET: 'gate-secret',
        TURNSTILE_SECRET_KEY: 'ts-secret',
        TURNSTILE_SITE_KEY: 'site-key',
        TURNSTILE_GATE_COUNTRIES: 'XA',
        TURNSTILE_GATE_BIND_IP: 'false',
      },
      ssrCache: { store: cache.store },
    });
    expect(gated.status).toBe(200);
    expect(gated.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(rendered).toBe(1);
    expect(await gated.text()).toBe('<article>post</article>');
  });
});

const gate = {
  TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_SECRET: 'secret', TURNSTILE_SECRET_KEY: 'key',
};

test('production country headers and optional async Sample IP verification handle failure and cache ranges', async () => {
  let calls = 0;
  const env = { ...gate, TURNSTILE_GATE_VERIFY_CRAWLERS: 'true' };
  const options = productionOptions(env, async (url) => {
    calls++;
    return Response.json({ prefixes: [String(url).endsWith('/ExampleBot.json')
      ? { ipv4Prefix: '192.0.2.0/24' } : { ipv6Prefix: '2001:db8::/48' }] });
  });
  const check = async (ip: string, opts = options) => (await handleRequest(
    direct('/@a/b', { headers: { 'cloudfront-viewer-country': 'XA', 'user-agent': 'ExampleBot' } }, ip),
    false, { fetch: async () => new Response('ok') }, opts,
  )).status;
  expect(await check('192.0.2.1', productionOptions(gate))).toBe(403);
  expect(await check('192.0.2.1', productionOptions({ ...gate, TURNSTILE_GATE_TRUSTED_HOPS: '0' }))).toBe(200);
  expect(await check('192.0.2.1', productionOptions(env, async () => new Response(null, { status: 503 })))).toBe(403);
  expect(await check('192.0.2.1')).toBe(200);
  expect(await check('2001:db8::1')).toBe(200);
  expect(await check('198.51.100.1')).toBe(403);
  expect(calls).toBe(2);
  expect(await check('192.0.2.1', { env, turnstile: { isVerifiedCrawler: async () => { throw Error(); } } })).toBe(403);
});

test('HEAD consistently drops bodies and retains status and representation headers', async () => {
  const options = {
    env: { ...gate, RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1' },
    rateLimit: { store: createMemoryRateLimitStore() }, ssrCache: { store: memoryCache().store },
  };
  for (const [path, status, header] of [
    ['/healthz', 200, 'content-type'], ['/graphql', 403, 'cache-control'], ['/@a/b', 403, 'cache-control'],
    ['/recent', 200, 'content-length'], ['/recent', 429, 'retry-after'], ['/proxy/v3/graphql', 404, ''],
  ] as const) {
    const request = direct(path, { method: 'HEAD', headers: { 'cf-ipcountry': 'XA' } });
    const response = await handleRequest(request, false, {
      fetch: async () => new Response('html', { headers: { 'content-type': 'text/html', 'content-length': '4' } }),
    }, options);
    expect(response.status).toBe(status);
    expect(response.body).toBeNull();
    if (header) expect(response.headers.has(header), path).toBe(true);
  }
});

test('proxy preflight honors the supplied environment and the server mode', async () => {
  const origin = 'https://frontend.example';
  const request = direct('/proxy/v3/graphql', {
    method: 'OPTIONS', headers: { origin, 'Access-Control-Request-Method': 'POST' },
  });
  const ssr = { fetch: async () => { throw Error('unexpected SSR'); } };
  const preflight = (mode: boolean, enabled: string) => handleRequest(request, mode, ssr, {
    env: { VELOG_LOCAL_PROXY: enabled, VELOG_LOCAL_PROXY_ALLOWED_ORIGINS: origin },
  });
  expect((await preflight(false, '1')).status).toBe(404);
  expect((await preflight(true, '0')).status).toBe(404);
  const allowed = await preflight(true, '1');
  expect(allowed.status).toBe(204);
  expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(origin);
});

test('Markdown neither populates nor reads the post HTML cache', async () => {
  const cache = memoryCache();
  const options = {
    env: {}, ssrCache: { store: cache.store },
    geo: { fetchPost: async () => ({ ...DEMO_POST, body: 'original Markdown' }) },
  };
  const ssr = { fetch: async () => new Response('<article>HTML</article>', {
    headers: { 'Content-Type': 'text/html', Vary: 'Accept-Encoding' },
  }) };
  const get = (accept: string, cookie = '') => handleRequest(
    direct('/@velopert/' + DEMO_POST.url_slug, { headers: { accept, cookie } }), false, ssr, options,
  );
  for (const state of ['MISS', 'HIT', 'BYPASS']) {
    const before = cache.stats();
    const md = await get('text/markdown');
    expect(await md.text()).toEndWith('\n\noriginal Markdown');
    expect(cache.stats()).toEqual(before);
    const accept = state === 'HIT' ? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' : 'text/html';
    const html = await get(accept, state === 'BYPASS' ? 'refresh_token=session' : '');
    expect(html.headers.get('X-Velog-Cache')).toBe(state);
    expect(html.headers.get('Vary')).toBe('Accept-Encoding, Accept');
    expect(await html.text()).toBe('<article>HTML</article>');
  }
  expect(cache.stats()).toEqual({ gets: 2, sets: 1 });
});
