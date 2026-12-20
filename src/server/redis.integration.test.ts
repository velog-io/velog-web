import { RedisClient } from 'bun';
import { expect, test } from 'bun:test';
import { createRedisProvider } from './redisClient';

const executable = Bun.which('redis-server');

test.skipIf(!executable)('disposable Redis initializes, repairs and expires fixed windows atomically', async () => {
  const port = String(20000 + Math.floor(Math.random() * 30000));
  const password = crypto.randomUUID();
  const server = Bun.spawn([
    executable!, '--bind', '127.0.0.1', '--port', port, '--requirepass', password,
    '--save', '', '--appendonly', 'no',
  ], { stdout: 'pipe', stderr: 'inherit' });
  const url = `redis://:${password}@127.0.0.1:${port}`;
  const admin = new RedisClient(url);
  let connection: RedisClient | undefined;
  try {
    const reader = server.stdout.getReader();
    let log = '';
    while (!log.includes('Ready to accept connections')) {
      const { value, done } = await reader.read();
      if (done) throw Error(log);
      log += new TextDecoder().decode(value);
    }
    reader.releaseLock();
    const provider = createRedisProvider({
      create: (url, options) => (connection = new RedisClient(url, options)),
    });
    const redis = provider({ REDIS_URL: url })!;
    const replies = await Promise.all(Array.from({ length: 16 }, () => redis.incrementWindow('rl:test', 60)));
    expect(replies.map(([count]) => count).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(await admin.ttl('rl:test')).toBeGreaterThan(0);
    await admin.set('rl:test', '20');
    expect(await redis.incrementWindow('rl:test', 1)).toEqual([21, 1]);
    expect(await redis.incrementWindow('rl:test', 60)).toEqual([22, 1]);
    await Bun.sleep(1100);
    expect(await redis.incrementWindow('rl:test', 60)).toEqual([1, 60]);
  } finally {
    connection?.close();
    admin.close();
    server.kill();
    await server.exited;
  }
});
