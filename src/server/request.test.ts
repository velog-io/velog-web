import { samplePolicy } from '../../test/trafficFixture';
import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { DEMO_POST } from '../lib/graphql/demoPost';
import { handleRequest, serverConfig, productionOptions } from '../../server';
import serverEntry from '../server';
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

test('Start handles client disconnects before its default 500 error logger', async () => {
  const controller = new AbortController();
  const request = direct('/demo/post', { signal: controller.signal });
  controller.abort(new DOMException('The connection was closed.', 'AbortError'));
  const response = await serverEntry.fetch(request);
  expect(response.status).toBe(499);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
});

test('SSR compression only handles cancellation from the current request', async () => {
  const render = (disconnected: boolean) => {
    const controller = new AbortController();
    const request = direct('/demo/post', { signal: controller.signal, headers: { 'Accept-Encoding': 'gzip' } });
    const ssr = {
      async fetch() {
        const body = new ReadableStream({
          pull(stream) {
            controller.abort();
            stream.error(disconnected ? request.signal.reason : new DOMException('Upstream failed', 'AbortError'));
          },
        });
        return new Response(body, { headers: { 'Content-Type': 'text/html' } });
      },
    };
    return handleRequest(request, false, ssr, { env: {} });
  };

  expect((await render(true)).status).toBe(499);
  await expect(render(false)).rejects.toThrow('Upstream failed');
});

test('old subscriptions and email links redirect without forwarding query strings or rendering HTML', async () => {
  const ssr = { fetch: async () => { throw new Error('Unexpected SSR'); } };
  const base = 'https://v2.velog.io';
  for (const method of ['GET', 'HEAD']) {
    for (const path of ['/rss', '/atom/', '/rss/@velopert', '/atom/@velopert/', '/rss/user-name', '/atom/%40a_b']) {
      const res = await handleRequest(new Request(base + path + '?test=1', { method }), false, ssr);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://v3.velog.io' + path.replace('/atom', '/rss').replace(/\/$/, ''));
    }
    const url = base + '/api/v2/common/email/unsubscribe?token=old&next=https://example.com';
    const res = await handleRequest(new Request(url, { method }), false, ssr);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://velog.io/unsubscribe');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.body).toBeNull();
  }
  for (const path of ['/rss/a/b', '/rss//other', '/atom/%2Fexample.com', '/graphql']) {
    expect((await handleRequest(new Request(base + path), false, ssr)).status).toBe(404);
  }
  expect((await handleRequest(new Request(base + '/rss', { method: 'POST' }), false, ssr)).status).toBe(405);
});

test('bad URL escapes and disabled proxy requests stop before SSR', async () => {
  const ssr = { fetch: async () => new Response('unexpected') };
  for (const [path, status] of [['/%zz', 400], ['/proxy/v3/graphql', 404], ['/proxy/unknown', 404]] as const) {
    const response = await handleRequest(new Request('http://localhost' + path), false, ssr);
    expect(response.status).toBe(status);
  }
});

test('missing build assets bypass SSR and never cache a transient 404', async () => {
  const ssr = { fetch: async () => { throw new Error('Unexpected SSR'); } };
  for (const method of ['GET', 'HEAD']) {
    const response = await handleRequest(direct('/assets/missing-chunk.js', { method }), false, ssr);
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.body).toBeNull();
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
  test('canary noindex stays out of shared SSR entries in either cache order', async () => {
    const ssr = { fetch: async () => new Response('<article>post</article>', {
      headers: { 'Content-Type': 'text/html' },
    }) };
    for (const first of ['canary.velog.io', 'velog.io']) {
      const options = { env: {}, ssrCache: { store: memoryCache().store } };
      const hosts = [first, 'velog.io', 'canary.velog.io', 'CANARY.VELOG.IO.:443', 'canary.velog.io.example.org'];
      for (const [i, host] of hosts.entries()) {
        const request = new Request('https://' + host + '/@user/hello', {
          method: i === 3 ? 'HEAD' : 'GET',
          headers: { 'x-forwarded-host': 'canary.velog.io', 'accept-encoding': 'gzip' },
        });
        const res = await handleRequest(request, false, ssr, options);
        expect(res.headers.get('X-Velog-SSR-Cache')).toBe(i === 0 ? 'MISS' : 'HIT');
        expect(res.headers.get('X-Robots-Tag')).toBe(
          host === 'canary.velog.io' || i === 3 ? 'noindex' : null,
        );
        await res.text();
      }
    }
  });

  test('canary covers non-post pages, preserves other robots directives and session cookies', async () => {
    const ssr = { fetch: async () => new Response('page', {
      headers: [['Content-Type', 'text/html'], ['X-Robots-Tag', 'nofollow'],
        ['Set-Cookie', 'a=1'], ['Set-Cookie', 'b=2']],
    }) };
    const get = (path: string) => handleRequest(new Request('https://canary.velog.io' + path), false, ssr, {
      env: {}, geo: { getSitemaps: async () => ['https://velog.io/sitemap/general.xml'] },
    });
    const home = await get('/');
    expect(home.headers.get('X-Robots-Tag')).toBe('nofollow, noindex');
    expect(home.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect((await get('/robots.txt')).headers.get('X-Robots-Tag')).toBe('noindex');
    expect((await get('/%zz')).headers.get('X-Robots-Tag')).toBe('noindex');
  });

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

    const adsFile = Bun.file(new URL('../../public/ads.txt', import.meta.url));
    for (const method of ['GET', 'HEAD']) {
      const ads = await handleRequest(direct('/ads.txt', {
        method, headers: { 'Accept-Encoding': 'br' },
      }), false, ssr);
      expect(ads.status).toBe(200);
      expect(ads.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
      expect(ads.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(ads.headers.get('Content-Encoding')).toBeNull();
      expect(ads.headers.get('Content-Length')).toBe(String(method === 'HEAD' ? 0 : adsFile.size));
      if (method === 'HEAD') expect(ads.body).toBeNull();
      else expect(await ads.bytes()).toEqual(await adsFile.bytes());
    }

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
      TURNSTILE_GATE_SECRET_KEY: 'ts-secret',
      TURNSTILE_GATE_SITE_KEY: 'site-key',
      TURNSTILE_GATE_COUNTRIES: 'XA',
      RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'false',
    };
    const blocked = await handleRequest(new Request('http://localhost/@user/hello'), false, ssr, {
      env, turnstile: { lookupCountry: () => 'XA' }, ssrCache: { store: cache.store },
    });
    expect(blocked.status).toBe(403);
    expect(await blocked.text()).not.toContain('SECRET_POST_BODY');
    expect(blocked.headers.get('X-Velog-Cache')).toBeNull();
    expect(cache.stats().gets).toBe(0);
    expect(calls).toBe(0);

    const limited = await handleRequest(direct('/recent'), false, ssr, {
      env: { RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(limited.status).toBe(200);
    expect(limited.headers.get('X-RateLimit-Limit')).toBe('1');
    expect(limited.headers.get('X-Velog-Cache')).toBe('MISS');
    await limited.text();
    const again = await handleRequest(direct('/recent'), false, ssr, {
      env: { RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(again.status).toBe(200);

    const shared = createMemoryRateLimitStore();
    const rateEnv = { RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'on', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' };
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
      env: { RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '10' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(stamped.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(stamped.headers.get('Set-Cookie')).toContain('access_token=new');
    expect(stamped.headers.get('X-RateLimit-Limit')).toBe('10');
    expect(cache.values.has('velog-web:development:ssr:v1:/trending')).toBe(false);

    const pass = signPassCookie({
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 950,
      ip: '0.0.0.0/24',
      ua: userAgentFingerprint(null),
    }, 'gate-secret');
    let rendered = 0;
    const gated = await handleRequest(new Request('http://localhost/@user/hello', {
      headers: { cookie: `${PASS_COOKIE_NAME}=${pass}` },
    }), false, {
      fetch: async () => {
        rendered += 1;
        return new Response('<article>post</article>', { headers: { 'Content-Type': 'text/html' } });
      },
    }, {
      env: {
        TURNSTILE_GATE_MODE: 'enforce',
        TURNSTILE_GATE_SECRET: 'gate-secret',
        TURNSTILE_GATE_SECRET_KEY: 'ts-secret',
        TURNSTILE_GATE_SITE_KEY: 'site-key',
        TURNSTILE_GATE_COUNTRIES: 'XA',
        TURNSTILE_GATE_BIND_IP: 'false',
      },
      turnstile: { lookupCountry: () => 'XA' },
      ssrCache: { store: cache.store },
    });
    expect(gated.status).toBe(200);
    expect(gated.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(rendered).toBe(1);
    expect(await gated.text()).toBe('<article>post</article>');
  });
});

const gate = {
  TURNSTILE_GATE_COUNTRIES: 'XA,XB,XC',
  GEOIP_COUNTRY_DB_PATH: fileURLToPath(new URL('../../test/fixtures/maxmind/GeoIP2-Country-Test.mmdb', import.meta.url)),
  TURNSTILE_GATE_MODE: 'enforce', TURNSTILE_GATE_SECRET: 'secret',
  TURNSTILE_GATE_SITE_KEY: 'site', TURNSTILE_GATE_SECRET_KEY: 'key',
};

test('production GeoIP uses the trusted client IP and ignores country headers', async () => {
  const env = { ...gate, TURNSTILE_GATE_COUNTRIES: 'CN,JP' };
  const ranges = async () => Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] });
  const alb = await productionOptions(env, ranges);
  const peer = await productionOptions({ ...env, TURNSTILE_GATE_TRUSTED_HOPS: '0' }, ranges);
  const proxies = await productionOptions({ ...env, TURNSTILE_GATE_TRUSTED_HOPS: '2' }, ranges);
  const check = async (xff: string, spoof: string, opts = alb, ip = '127.0.0.1') => (await handleRequest(
    direct('/@a/b', { headers: {
      'x-forwarded-for': xff, 'cf-ipcountry': spoof, 'cloudfront-viewer-country': spoof, 'x-country-code': spoof,
    } }, ip), false, { fetch: async () => new Response('article') }, opts,
  )).status;
  // MaxMind's synthetic dataset maps these addresses to GB, CN and JP.
  expect(await check('81.2.69.142, 175.16.199.0', 'XD')).toBe(403);
  expect(await check('175.16.199.0, 81.2.69.142', 'CN')).toBe(200);
  expect(await check('175.16.199.0, 81.2.69.142', 'XD', proxies)).toBe(403);
  expect(await check('2001:218::', 'XD')).toBe(403);
  expect(await check('175.16.199.0', 'CN', peer, '81.2.69.142')).toBe(200);
  expect(await check('81.2.69.142', 'XD', peer, '::ffff:175.16.199.0')).toBe(403);
  expect(await check('invalid', 'CN')).toBe(200);
  expect(await check('10.0.0.1', 'CN')).toBe(200);
});

test('single-country exemption uses GeoIP and preserves verified crawler access', async () => {
  const options = await productionOptions({
    ...gate, NODE_ENV: 'production', RATE_LIMIT_ENABLED: 'false',
    TRAFFIC_POLICY: JSON.stringify({ ...samplePolicy, TURNSTILE_GATE_COUNTRIES: '!GB' }),
  }, async () => Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] }));
  const check = async (ip: string, path = '/recent') => (await handleRequest(
    direct(path, { headers: { 'x-forwarded-for': ip, 'cf-ipcountry': 'GB' } }),
    false, { fetch: async () => new Response('ok') }, options,
  )).status;
  // The MaxMind test database identifies only the first address below as GB.
  expect(await check('81.2.69.142')).toBe(200);
  expect(await check('2001:218::')).toBe(403);
  expect(await check('10.0.0.1')).toBe(403);
  expect(await check('10.0.0.1', '/graphql')).toBe(403);
  expect(await check('192.0.2.1')).toBe(200);
});

test('production enforce requires the dedicated gate keys even with publish keys set', async () => {
  const env = {
    ...gate, NODE_ENV: 'production', TRAFFIC_POLICY: JSON.stringify(samplePolicy),
    VITE_TURNSTILE_SITE_KEY: 'publish-site', TURNSTILE_SITE_KEY: 'legacy-site', TURNSTILE_SECRET_KEY: 'publish-secret',
  };
  for (const name of ['TURNSTILE_GATE_SECRET', 'TURNSTILE_GATE_SITE_KEY', 'TURNSTILE_GATE_SECRET_KEY']) {
    for (const value of [undefined, '   ']) {
      await expect(productionOptions({ ...env, [name]: value })).rejects.toThrow(name);
    }
  }
  expect((await productionOptions(env)).turnstile?.lookupCountry?.('175.16.199.0')).toBe('CN');
});

test('a country-specific gate requires a readable DB at startup, off and wildcard do not', async () => {
  const env = { ...gate, GEOIP_COUNTRY_DB_PATH: '/nonexistent/GeoLite2-Country.mmdb' };
  await expect(productionOptions(env)).rejects.toThrow();
  await expect(productionOptions({ ...env, TURNSTILE_GATE_MODE: 'log' })).rejects.toThrow();
  expect((await productionOptions({ ...env, TURNSTILE_GATE_MODE: 'off' })).turnstile?.lookupCountry).toBeUndefined();
  expect((await productionOptions({ ...env, TURNSTILE_GATE_COUNTRIES: '*' })).turnstile?.lookupCountry).toBeUndefined();
});

test('production gate verifies configured IPs using the configured feeds', async () => {
  let calls = 0;
  const env = { ...gate, TRAFFIC_POLICY: JSON.stringify({ ...samplePolicy, TURNSTILE_GATE_COUNTRIES: '*' }) };
  const options = await productionOptions(env, async (url) => {
    calls++;
    return Response.json({ prefixes: [String(url).endsWith('/public.json')
      ? { ipv4Prefix: '192.0.2.0/24' } : { ipv6Prefix: '2001:db8::/48' }] });
  });
  const check = async (ip: string, opts = options, path = '/@a/b') => (await handleRequest(
    direct(path, { headers: { 'user-agent': 'ExampleBot' } }, ip),
    false, { fetch: async () => new Response('ok') }, opts,
  )).status;
  expect(await check('192.0.2.1', await productionOptions({ ...gate, TURNSTILE_GATE_TRUSTED_HOPS: '0' }))).toBe(200);
  expect(await check('192.0.2.1', await productionOptions(env, async () => new Response(null, { status: 503 })))).toBe(403);
  for (const path of ['/', '/@a/posts', '/@a/b', '/tags/react', '/search']) {
    expect(await check('192.0.2.1', options, path)).toBe(200);
    expect(await check('2001:db8::1', options, path)).toBe(200);
    expect(await check('198.51.100.1', options, path)).toBe(403);
  }
  expect(calls).toBe(2);
  expect(await check('192.0.2.1', { ...options, turnstile: { isVerifiedCrawler: async () => { throw Error(); } } })).toBe(403);
});

test('AI exemptions require both the product token and trusted IP at country and rate gates', async () => {
  const env = {
    ...gate, TRAFFIC_POLICY: JSON.stringify({ ...samplePolicy, RATE_LIMIT_MAX_REQUESTS: 1 }), TURNSTILE_GATE_TRUSTED_HOPS: '1',
    RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_TRUSTED_HOPS: '1',
  };
  const options = await productionOptions(env, async url => {
    if (String(url) === 'https://example.org/alpha.json') {
      return Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] });
    }
    if (String(url) === 'https://example.org/delta.json') {
      return Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.96/32' }] });
    }
    if (String(url) === 'https://example.org/echo.json') {
      return Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.80/32' }] });
    }
    if (String(url) === 'https://example.org/services') {
      return new Response(`expires_after = 950
        [[prefix_sets]]
        name = "crawling"
        ipv4_prefixes = ["198.51.100.0/24"]
        [[services]]
        name = "two"
        prefix_sets = ["crawling"]`);
    }
    return Response.json({ prefixes: [{ ipv4Prefix: '203.0.113.0/24' }] });
  });
  const store = createMemoryRateLimitStore();
  const check = async (agent: string, xff: string, country = 'XC') => (await handleRequest(
    direct('/@a/b', { headers: { 'user-agent': agent, 'x-forwarded-for': xff } }),
    false, { fetch: async () => new Response('article') },
    { ...options, turnstile: { ...options.turnstile, lookupCountry: () => country }, rateLimit: { store } },
  )).status;
  for (const [agent, ip, other] of [
    ['alpha', '192.0.2.1', '198.51.100.1'],
    ['two', '198.51.100.1', '192.0.2.1'],
    ['Mozilla/5.0 (compatible; delta/1.0; +https://example.org/delta)', '192.0.2.96', '192.0.2.80'],
    ['Mozilla/5.0 (compatible; echo/1.0; +https://example.org/echo)', '192.0.2.80', '192.0.2.96'],
  ]) {
    expect(await check(agent, ip + ', ' + other)).toBe(403);
    expect(await check('Mozilla/5.0', ip)).toBe(403);
    expect(await check(agent, other + ', ' + ip)).toBe(200);
    expect(await check(agent, ip, 'XD')).toBe(200);
    expect(await check('Mozilla/5.0', ip, 'XD')).toBe(429);
  }
});

test('HEAD consistently drops bodies and retains status and representation headers', async () => {
  const options = {
    env: { ...gate, TURNSTILE_GATE_COUNTRIES: 'XA', RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1' },
    rateLimit: { store: createMemoryRateLimitStore() }, ssrCache: { store: memoryCache().store },
  };
  for (const [path, country, status, header] of [
    ['/healthz', 'XA', 200, 'content-type'], ['/graphql', 'XA', 403, 'cache-control'],
    ['/@a/b', 'XA', 403, 'cache-control'], ['/recent', 'XA', 403, 'cache-control'],
    ['/recent', 'XD', 200, 'content-length'], ['/recent', 'XD', 200, 'content-length'],
    ['/proxy/v3/graphql', 'XA', 404, ''],
  ] as const) {
    const request = direct(path, { method: 'HEAD' });
    const response = await handleRequest(request, false, {
      fetch: async () => new Response('html', { headers: { 'content-type': 'text/html', 'content-length': '4' } }),
    }, { ...options, turnstile: { lookupCountry: () => country } });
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

test('configured IPs pass both gates and other countries can clear a 429 immediately', async () => {
  const options = {
    ...await productionOptions({ ...gate, RATE_LIMIT_ENABLED: 'true', TRAFFIC_POLICY: JSON.stringify({ ...samplePolicy, RATE_LIMIT_MAX_REQUESTS: 1 }) },
      async () => Response.json({ prefixes: [{ ipv4Prefix: '192.0.2.0/24' }] })),
    rateLimit: { store: createMemoryRateLimitStore() },
  };
  options.turnstile = { ...options.turnstile, verifier: async () => ({ success: true, action: 'post_gate' }) };
  const run = (ip: string, country: string, path = '/@a/b', cookie = '', body?: URLSearchParams) =>
    handleRequest(direct(path, { method: body ? 'POST' : 'GET', body,
      headers: { 'user-agent': 'ExampleBot', cookie } }, ip),
    false, { fetch: async () => new Response('article') }, {
      ...options, turnstile: { ...options.turnstile, lookupCountry: () => country },
    });
  for (const country of ['XA', 'XD', 'XB', 'XC']) {
    expect((await run('192.0.2.1', country)).status).toBe(200);
  }
  const ip = '198.51.100.1';
  expect((await run(ip, 'XB')).status).toBe(403);
  expect((await run(ip, 'XD')).status).toBe(200);
  const blocked = await run(ip, 'XD');
  expect(blocked.status).toBe(429);
  expect(blocked.headers.has('retry-after')).toBe(false);
  expect(await blocked.text()).toContain('/__challenge/verify');
  const api = await run(ip, 'XD', '/graphql');
  expect(api.status).toBe(429);
  expect(api.headers.has('retry-after')).toBe(false);
  expect(await api.text()).toContain('CHALLENGE_REQUIRED');
  const cleared = await run(ip, 'XD', '/__challenge/verify', '', new URLSearchParams({ token: 'ok', returnTo: '/@a/b' }));
  expect(cleared.status).toBe(302);
  const cookie = cleared.headers.get('set-cookie')!.split(';')[0];
  expect(await (await run(ip, 'XD', '/@a/b', cookie)).text()).toBe('article');
  expect((await run(ip, 'XB', '/@a/b', cookie)).status).toBe(429);
});
