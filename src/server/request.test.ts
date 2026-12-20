import { describe, expect, test } from 'bun:test';
import { handleRequest, serverConfig } from '../../server';
import { createMemoryRateLimitStore } from './rateLimit';
import type { SsrCacheStore } from './ssrCache';
import { PASS_COOKIE_NAME, signPassCookie, userAgentFingerprint } from './turnstileGate';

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
    const health = await handleRequest(new Request('http://localhost/healthz'), false, ssr);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    expect(health.headers.get('X-Velog-Cache')).toBeNull();

    const ads = await handleRequest(new Request('http://localhost/ads.txt'), false, ssr);
    expect(ads.status).toBe(200);
    expect(await ads.text()).toBe('google.com, pub-5574866530496701, DIRECT, f08c47fec0942fa0');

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
    cache.values.set('ssr:/@user/hello', '<p>SECRET_POST_BODY</p>');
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
      TURNSTILE_GATE_COUNTRIES: 'SG',
      RATE_LIMIT_ENABLED: 'false',
    };
    const blocked = await handleRequest(new Request('http://localhost/@user/hello', {
      headers: { 'cf-ipcountry': 'SG' },
    }), false, ssr, { env, ssrCache: { store: cache.store } });
    expect(blocked.status).toBe(403);
    expect(await blocked.text()).not.toContain('SECRET_POST_BODY');
    expect(blocked.headers.get('X-Velog-Cache')).toBeNull();
    expect(cache.stats().gets).toBe(0);
    expect(calls).toBe(0);

    const limited = await handleRequest(new Request('http://localhost/recent'), false, ssr, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(limited.status).toBe(200);
    expect(limited.headers.get('X-RateLimit-Limit')).toBe('1');
    expect(limited.headers.get('X-Velog-Cache')).toBe('MISS');
    const again = await handleRequest(new Request('http://localhost/recent'), false, ssr, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(again.status).toBe(200);

    const shared = createMemoryRateLimitStore();
    const rateEnv = { RATE_LIMIT_ENABLED: 'on', RATE_LIMIT_MAX_REQUESTS: '1', RATE_LIMIT_WINDOW_SECONDS: '60' };
    const first = await handleRequest(new Request('http://localhost/search'), false, ssr, {
      env: rateEnv,
      rateLimit: { store: shared, now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('X-RateLimit-Remaining')).toBe('0');
    const second = await handleRequest(new Request('http://localhost/search'), false, ssr, {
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
    expect(cache.values.get('ssr:/recent?a=1&b=2')).toBe('<p>render-1</p>');

    const personalized = { fetch: async () => new Response('<p>private</p>', {
      status: 200,
      headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'access_token=new' },
    }) };
    const stamped = await handleRequest(new Request('http://localhost/trending'), false, personalized, {
      env: { RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '10' },
      rateLimit: { store: createMemoryRateLimitStore(), now: () => 0 },
      ssrCache: { store: cache.store },
    });
    expect(stamped.headers.get('X-Velog-Cache')).toBe('MISS');
    expect(stamped.headers.get('Set-Cookie')).toContain('access_token=new');
    expect(stamped.headers.get('X-RateLimit-Limit')).toBe('10');
    expect(cache.values.has('ssr:/trending')).toBe(false);

    const pass = signPassCookie({
      exp: 2_000_000_000,
      ip: '0.0.0.0/24',
      ua: userAgentFingerprint(null),
    }, 'gate-secret');
    let rendered = 0;
    const gated = await handleRequest(new Request('http://localhost/@user/hello', {
      headers: { 'cf-ipcountry': 'SG', cookie: `${PASS_COOKIE_NAME}=${pass}` },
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
        TURNSTILE_GATE_COUNTRIES: 'SG',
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
