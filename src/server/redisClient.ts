import { RedisClient } from "bun";

export type EnvLike = Record<string, string | undefined>;

export type RedisCommandClient = {
  send(command: "SCAN" | "DEL", args: string[]): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incrementWindow(key: string, seconds: number): Promise<[number, number]>;
};

const INCREMENT_WINDOW = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`;

/**
 * Build a Redis URL from the environment.
 * Returns null when neither REDIS_URL nor REDIS_HOST is set so local dev never opens a connection.
 */
export function resolveRedisUrl(env: EnvLike): string | null {
  const url = env.REDIS_URL?.trim();
  if (url) return url;
  const host = env.REDIS_HOST?.trim();
  if (!host) return null;
  const portValue = env.REDIS_PORT?.trim();
  const port = portValue && /^\d+$/.test(portValue) ? portValue : "6379";
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const password = env.REDIS_PASSWORD;
  if (password) return `redis://:${encodeURIComponent(password)}@${formattedHost}:${port}`;
  return `redis://${formattedHost}:${port}`;
}

type Connection = Pick<RedisClient, "connect" | "close" | "send" | "onclose"> & {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
};

export function createRedisProvider({
  create = (url, options) => new RedisClient(url, options),
  now = Date.now,
  timeoutMs = 800,
  maxPending = 128,
}: {
  create?: (url: string, options: Bun.RedisOptions) => Connection;
  now?: () => number;
  timeoutMs?: number;
  maxPending?: number;
} = {}) {
  let current: { url: string; client: Connection; commands: RedisCommandClient } | undefined;
  let openUntil = 0;
  let pending = 0;

  function discard() {
    const previous = current;
    current = undefined; // Ignore onclose, including delayed callbacks after replacement.
    try {
      previous?.client.close();
    } catch {
      // Already disconnected.
    }
  }

  function fail() {
    openUntil = now() + 5000;
    discard();
    console.warn("[velog-web] Redis unavailable, failing open");
  }

  function wrap(client: Connection): RedisCommandClient {
    let ready: Promise<void> | undefined;
    async function run<T>(operation: () => Promise<T>): Promise<T> {
      if (current?.client !== client || pending >= maxPending) throw new Error("Redis unavailable");
      pending++;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const work = (async () => {
        try {
          await (ready ??= client.connect());
          if (current?.client !== client) throw new Error("Redis disconnected");
          return await operation();
        } finally {
          // A timed-out operation counts until the underlying promise settles.
          pending--;
        }
      })();
      try {
        return await Promise.race([work, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Redis command timed out")), timeoutMs);
        })]);
      } catch (error) {
        if (current?.client === client) fail();
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    return {
      send: (command, args) => run(() => client.send(command, args)),
      get: (key) => run(() => client.get(key)),
      async set(key, value, ttl) {
        await run(() => client.set(key, value, "EX", Math.max(1, Math.trunc(ttl))));
      },
      incrementWindow(key, seconds) {
        return run(async () => {
          const result = await client.send("EVAL", [INCREMENT_WINDOW, "1", key, String(seconds)]);
          if (!Array.isArray(result) || result.length !== 2 || !result.every(Number.isSafeInteger)) {
            throw new Error("Invalid Redis counter reply");
          }
          return [result[0], result[1]] as [number, number];
        });
      },
    };
  }

  return (env: EnvLike): RedisCommandClient | null => {
    const url = resolveRedisUrl(env);
    if (!url || now() < openUntil) return null;
    if (current?.url === url) return current.commands;
    discard();
    try {
      const client = create(url, {
        connectionTimeout: timeoutMs,
        autoReconnect: false,
        enableOfflineQueue: false,
      });
      client.onclose = () => {
        if (current?.client === client) fail();
      };
      current = { url, client, commands: wrap(client) };
      return current.commands;
    } catch {
      fail();
      return null;
    }
  };
}

export const getSharedRedis = createRedisProvider();
