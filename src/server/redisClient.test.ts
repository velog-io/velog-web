import { expect, test } from 'bun:test';
import { getSharedRedis, resolveRedisUrl } from './redisClient';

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
