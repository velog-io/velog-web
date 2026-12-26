import { RedisClient } from 'bun';
import { expect, test } from 'bun:test';
import { createRedisRateLimitStore } from './rateLimitStore';
import { createRedisProvider } from './redisClient';

const executable = Bun.which('redis-server');

test.skipIf(!executable)('disposable Redis counts rolling views and serializes concurrent challenges and bans', async () => {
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
    const store = createRedisRateLimitStore({ REDIS_URL: url }, provider)!;
    const budget = { ip: 'test', windowSeconds: 60, max: 120, inspect: false, enforce: true, blockEligible: true,
      strikeLimit: 3, strikeWindowMs: 600_000, blockMs: 1_800_000 };
    const replies = await Promise.all(Array.from({ length: 16 }, () => store.check(budget, Date.now())));
    expect(replies.map(({ count }) => count).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(await admin.ttl('rl:{test}:views')).toBeGreaterThan(0);
    const short = { ...budget, ip: 'short', windowSeconds: 1 };
    expect((await store.check(short, Date.now())).count).toBe(1);
    await Bun.sleep(1100);
    expect((await store.check(short, Date.now())).count).toBe(1);

    let proof: string | undefined;
    for (let strike = 1; strike <= 3; strike++) {
      const run = () => store.check({ ...budget, ip: 'burst', max: 1, proof }, Date.now());
      expect((await run()).count).toBe(1);
      const burst = await Promise.all(Array.from({ length: 20 }, run));
      if (strike === 3) {
        expect(burst.every(result => result.blocked && (result.retryAfter ?? 0) > 0)).toBe(true);
        expect(Math.max(...burst.map(result => result.retryAfter ?? 0))).toBe(budget.blockMs / 1000);
        expect(await admin.ttl('rl:{burst}:block')).toBeGreaterThan(1795);
      } else {
        proof = burst[0].challenge;
        expect(proof).toBeTruthy();
        expect(burst.every(result => result.challenge === proof)).toBe(true);
        expect(await admin.ttl('rl:{burst}:gate')).toBe(-1);
        expect(await admin.llen('rl:{burst}:strikes')).toBe(strike);
      }
    }
    expect((await store.check({ ...budget, ip: 'burst', inspect: true }, Date.now())).blocked).toBe(true);
    let exemptProof: string | undefined;
    for (let i = 1; i <= 10; i++) {
      const exempt = { ...budget, ip: 'exempt', blockEligible: false, max: 1, proof: exemptProof };
      expect((await store.check(exempt, Date.now())).count).toBe(1);
      const result = await store.check(exempt, Date.now());
      expect(result.blocked).toBe(false);
      expect(result.wouldBlock).toBe(i === 3);
      expect((await store.check(exempt, Date.now())).wouldBlock).toBe(false);
      exemptProof = result.challenge;
    }
    expect(await admin.ttl('rl:{exempt}:block')).toBe(-2);
    expect(await admin.ttl('rl:{exempt}:observed')).toBeGreaterThan(1795);
    expect((await store.check({ ...budget, ip: 'other' }, Date.now())).count).toBe(1);
  } finally {
    connection?.close();
    admin.close();
    server.kill();
    await server.exited;
  }
});
