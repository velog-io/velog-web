import { describe, expect, test } from 'bun:test';
import {
  applyRateLimit,
  createMemoryRateLimitStore,
  createRedisRateLimitStore,
  extractClientIp,
  isRateLimitBypassPath,
} from './rateLimit';

const enabled = {
  RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'true',
  RATE_LIMIT_WINDOW_SECONDS: '60',
  RATE_LIMIT_MAX_REQUESTS: '2',
  RATE_LIMIT_TRUSTED_HOPS: '1',
};

describe('client IP', () => {
  test('uses the rightmost Nth X-Forwarded-For hop and normalizes IPv4-mapped IPv6', () => {
    const header = ' 1.1.1.1, ::FFFF:8.8.8.8 , 9.9.9.9 ';
    expect(extractClientIp(header, 1)).toBe('9.9.9.9');
    expect(extractClientIp(header, 2)).toBe('8.8.8.8');
    expect(extractClientIp(header, 3)).toBe('1.1.1.1');
    expect(extractClientIp(header, 0)).toBe('9.9.9.9');
    expect(extractClientIp(header, 99)).toBe('1.1.1.1');
    expect(extractClientIp(null, 1)).toBe('unknown');
    expect(extractClientIp(' , ', 1)).toBe('unknown');
    const many = Array.from({ length: 12 }, (_, index) => `ip${index}`).join(', ');
    expect(extractClientIp(many, 10)).toBe('ip2');
  });
});

function budget(ip: string, windowSeconds: number) {
  return { ip, windowSeconds, max: 120, inspect: false, enforce: true,
    blockEligible: false, strikeLimit: 3, strikeWindowMs: 600_000, blockMs: 1_800_000 };
}

describe('memory store', () => {
  test('expires windows and evicts the oldest keys past capacity', async () => {
    const store = createMemoryRateLimitStore(2);
    expect((await store.check(budget('a', 60), 0)).count).toBe(1);
    expect((await store.check(budget('a', 60), 59_000)).count).toBe(2);
    expect((await store.check(budget('a', 60), 60_000)).count).toBe(2);

    const bounded = createMemoryRateLimitStore(2);
    await bounded.check(budget('a', 100), 0);
    await bounded.check(budget('b', 100), 0);
    await bounded.check(budget('c', 100), 0);
    expect((await bounded.check(budget('c', 100), 0)).count).toBe(2);
    expect((await bounded.check(budget('a', 100), 0)).count).toBe(1);
  });
});

describe('applyRateLimit', () => {
  test('is disabled by default and bypasses static paths without counting', async () => {
    const store = createMemoryRateLimitStore();
    const open = await applyRateLimit(Object.assign(new Request('http://localhost/'), { ip: '127.0.0.1' }), { env: {}, store, now: () => 0 });
    expect(open).toEqual({ limited: false });

    expect(isRateLimitBypassPath('/assets/app.js')).toBe(true);
    expect(isRateLimitBypassPath('/favicon.ico')).toBe(true);
    expect(isRateLimitBypassPath('/favicons/favicon-32x32.png')).toBe(true);
    expect(isRateLimitBypassPath('/ads.txt')).toBe(true);
    expect(isRateLimitBypassPath('/healthz')).toBe(true);
    expect(isRateLimitBypassPath('/')).toBe(false);

    for (const path of ['/assets/app.js', '/favicon.ico', '/favicons/a.png', '/ads.txt', '/healthz']) {
      const decision = await applyRateLimit(new Request(`http://localhost${path}`), { env: enabled, store, now: () => 0 });
      expect(decision.limited).toBe(false);
      if (!decision.limited) expect(decision.headers).toBeUndefined();
    }
    const counted = await applyRateLimit(Object.assign(new Request('http://localhost/'), { ip: '127.0.0.1' }), { env: enabled, store, now: () => 0 });
    expect(counted.limited).toBe(false);
    if (!counted.limited) expect(counted.headers?.['X-RateLimit-Remaining']).toBe('1');
  });

  test('sets rate limit headers and returns 429 once the window is exhausted', async () => {
    const store = createMemoryRateLimitStore();
    const env = enabled;
    const request = () => new Request('http://localhost/search', { headers: { 'x-forwarded-for': '::ffff:1.2.3.4' } });
    const first = await applyRateLimit(request(), { env, store, now: () => 1_000 });
    const second = await applyRateLimit(request(), { env, store, now: () => 1_000 });
    const third = await applyRateLimit(request(), { env, store, now: () => 1_000 });
    expect(first.limited).toBe(false);
    if (!first.limited) {
      expect(first.headers).toEqual({
        'X-RateLimit-Limit': '2',
        'X-RateLimit-Remaining': '1',
        'X-RateLimit-Reset': '61',
      });
    }
    expect(second.limited).toBe(false);
    if (!second.limited) expect(second.headers?.['X-RateLimit-Remaining']).toBe('0');
    expect(third.limited).toBe(true);
    if (third.limited) {
      expect(third.response.status).toBe(429);
      expect(await third.response.text()).toBe('Too Many Requests');
      expect(third.response.headers.get('Retry-After')).toBe('60');
      expect(third.response.headers.get('X-RateLimit-Limit')).toBe('2');
      expect(third.response.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(third.response.headers.get('X-RateLimit-Reset')).toBe('61');
    }

    const otherHop = await applyRateLimit(new Request('http://localhost/search', {
      headers: { 'x-forwarded-for': '5.5.5.5, 9.9.9.9' },
    }), { env: { ...env, RATE_LIMIT_TRUSTED_HOPS: '2' }, store, now: () => 1_000 });
    expect(otherHop.limited).toBe(false);
    if (!otherHop.limited) expect(otherHop.headers?.['X-RateLimit-Remaining']).toBe('1');
  });

  test('fails open when the store throws and does not connect without Redis config', async () => {
    expect(createRedisRateLimitStore({})).toBeNull();
    const decision = await applyRateLimit(Object.assign(new Request('http://localhost/'), { ip: '127.0.0.1' }), {
      env: enabled,
      now: () => 0,
      store: {
        async check() {
          throw new Error('redis down');
        },
      },
    });
    expect(decision).toEqual({ limited: false });
  });
});

test('direct peers have separate budgets, absent addresses do not share a bucket', async () => {
  const env = { ...enabled, RATE_LIMIT_MAX_REQUESTS: '1' };
  const store = createMemoryRateLimitStore();
  const check = (ip: string, forwarded = ' , ', hops = '1') =>
    applyRateLimit(Object.assign(new Request('https://example.com', {
      headers: { 'x-forwarded-for': forwarded },
    }), { ip }), { env: { ...env, RATE_LIMIT_TRUSTED_HOPS: hops }, store });
  expect(await check('')).toEqual({ limited: false });
  expect((await check('::ffff:192.0.2.1')).limited).toBe(false);
  expect((await check('192.0.2.2')).limited).toBe(false);
  expect((await check('192.0.2.1', '192.0.2.99', '0')).limited).toBe(true);
});

test('at capacity a renewed expired key keeps its slot and FIFO eviction stays bounded', async () => {
  const store = createMemoryRateLimitStore();
  for (let i = 0; i < 20000; i++) await store.check(budget(String(i), 60), 0);
  expect((await store.check(budget('10000', 60), 1)).count).toBe(2);
  expect((await store.check(budget('9999', 60), 1)).count).toBe(1);
  expect((await store.check(budget('19999', 60), 60000)).count).toBe(1);
});
