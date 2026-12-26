import { expect, test } from 'bun:test';
import { applyRateLimit } from './rateLimit';
import { createRedisProvider, getSharedRedis, resolveRedisUrl } from './redisClient';

test('redis stays disabled unless REDIS_URL or REDIS_HOST is set', () => {
  expect(resolveRedisUrl({})).toBeNull();
  expect(resolveRedisUrl({ REDIS_URL: '   ', REDIS_HOST: '  ' })).toBeNull();
  expect(getSharedRedis({})).toBeNull();
});

test('redis URL prefers REDIS_URL and otherwise builds host, port, and password', () => {
  expect(resolveRedisUrl({ REDIS_URL: 'rediss://example/0', REDIS_HOST: 'ignored' })).toBe('rediss://example/0');
  expect(resolveRedisUrl({ REDIS_HOST: '127.0.0.1' })).toBe('redis://127.0.0.1:6379');
  expect(resolveRedisUrl({ REDIS_HOST: 'cache.internal', REDIS_PORT: '6380' })).toBe('redis://cache.internal:6380');
  expect(resolveRedisUrl({ REDIS_HOST: '::1' })).toBe('redis://[::1]:6379');
  expect(resolveRedisUrl({ REDIS_HOST: '127.0.0.1', REDIS_PORT: 'nope', REDIS_PASSWORD: 's p' })).toBe(
    'redis://:s%20p@127.0.0.1:6379',
  );
});

const env = { REDIS_HOST: 'cache', RATE_LIMIT_WINDOW_SECONDS: '60', RATE_LIMIT_DEBUG: 'true', RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_MAX_REQUESTS: '1' };

function adapter() {
  return {
    onclose: null as Bun.RedisClient['onclose'],
    async connect() {},
    close() {},
    async get() { return 'ok'; },
    async set() {},
    async send() { return [1, 60]; },
  };
}

test('one EVAL per increment returns the counter and remaining window, including concurrent starts', async () => {
  let connections = 0;
  let calls = 0;
  const provider = createRedisProvider({
    create: () => ({
      ...adapter(),
      async connect() { connections++; },
      async send(command, [script, keys, key, , , , , seconds]) {
        expect(command).toBe('EVAL');
        expect([keys, key, seconds]).toEqual(['5', 'rl:{192.0.2.1}:views', '60000']);
        expect(script).toContain("redis.call('LPUSH', views, now)");
        expect(script).toContain("redis.call('PTTL', block)");
        expect(script).toContain("redis.call('PEXPIRE', views, duration)");
        return [++calls, calls === 1 ? 60000 : 0, 0, calls === 1 ? '' : 'all:test'];
      },
    }),
  });
  const request = Object.assign(new Request('https://example.com'), { ip: '192.0.2.1' });
  const run = () => applyRateLimit(request, { env, redisProvider: provider, now: () => 1000 });
  const [first, second] = await Promise.all([run(), run()]);
  expect(connections).toBe(1);
  expect(calls).toBe(2);
  expect(!first.limited && first.headers?.['X-RateLimit-Reset']).toBe('61');
  expect(second.limited && second.response.headers.get('retry-after')).toBe('1');
});

test('configured Redis fails open through interruption and cooldown, then resumes Redis counters', async () => {
  let now = 0;
  let calls = 0;
  let closed = 0;
  const provider = createRedisProvider({
    now: () => now,
    create: (_, options) => {
      expect(options.enableOfflineQueue).toBe(false);
      expect(options.autoReconnect).toBe(false);
      return {
        ...adapter(),
        close() { closed++; },
        async send() {
          if (++calls === 2) throw Error('interrupted');
          return [calls, 59000, 0, calls === 1 ? '' : 'all:test'];
        },
      };
    },
  });
  const request = Object.assign(new Request('https://example.com'), { ip: '192.0.2.1' });
  const run = () => applyRateLimit(request, { env, redisProvider: provider });
  expect((await run()).limited).toBe(false);
  expect(await run()).toEqual({ limited: false });
  expect(await run()).toEqual({ limited: false });
  expect(calls).toBe(2);
  expect(closed).toBe(1);
  now = 5000;
  expect((await run()).limited).toBe(true);
  expect(calls).toBe(3);
});

test('timed out writes remain bounded until late completion and cannot reset the circuit', async () => {
  let now = 0;
  let writes = 0;
  let finish!: () => void;
  const provider = createRedisProvider({
    timeoutMs: 10, maxPending: 1, now: () => now,
    create: () => ({
      ...adapter(),
      async set() {
        writes++;
        await new Promise<void>(resolve => { finish = resolve; });
      },
    }),
  });
  const old = provider(env)!;
  await expect(old.set('a', 'b', 60)).rejects.toThrow('timed out');
  expect(provider(env)).toBeNull();
  now = 5000;
  const replacement = provider(env)!;
  await expect(replacement.get('a')).rejects.toThrow('unavailable');
  finish();
  await Bun.sleep(1);
  expect(await replacement.get('a')).toBe('ok');
  await expect(old.get('a')).rejects.toThrow('unavailable');
  expect(writes).toBe(1);
});

test('failed connects and terminal closes replace clients, stale close callbacks are ignored', async () => {
  let now = 0;
  const clients: ReturnType<typeof adapter>[] = [];
  const provider = createRedisProvider({
    now: () => now,
    create: () => {
      const client = adapter();
      if (!clients.length) client.connect = async () => { throw Error('offline'); };
      clients.push(client);
      return client;
    },
  });
  await expect(provider(env)!.get('key')).rejects.toThrow('offline');
  expect(provider(env)).toBeNull();
  now += 5000;
  expect(await provider(env)!.get('key')).toBe('ok');
  const other = { REDIS_HOST: 'replacement' };
  const fresh = provider(other)!;
  clients[1].onclose!.call(clients[1] as unknown as Bun.RedisClient, Error());
  expect(provider(other)).toBe(fresh);
  clients[2].onclose!.call(clients[2] as unknown as Bun.RedisClient, Error());
  expect(provider(other)).toBeNull();
  now += 5000;
  expect(await provider(other)!.get('key')).toBe('ok');
});

test('a timed out purge command only opens its own provider circuit', async () => {
  const shared = createRedisProvider({ create: adapter });
  const client = shared(env)!;
  const purge = createRedisProvider({
    timeoutMs: 10,
    create: () => ({
      ...adapter(),
      async send() { await Bun.sleep(30); return ['0', []]; },
    }),
  });
  await expect(purge(env)!.send('SCAN', ['0'])).rejects.toThrow('timed out');
  expect(purge(env)).toBeNull();
  expect(shared(env)).toBe(client);
  expect(await client.get('key')).toBe('ok');
  expect(await client.send('EVAL', ['return {1,60}', '0'])).toEqual([1, 60]);
});
