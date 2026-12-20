import { RedisClient } from "bun";

export type EnvLike = Record<string, string | undefined>;

export type RedisCommandClient = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
};

const COMMAND_TIMEOUT_MS = 800;
const CIRCUIT_OPEN_MS = 5_000;

let singleton: { url: string; client: RedisClient } | null = null;
let circuitOpenUntil = 0;
let circuitWarned = false;
let ignoreClose = false;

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

function tripCircuit(error: unknown): void {
  circuitOpenUntil = Date.now() + CIRCUIT_OPEN_MS;
  if (circuitWarned) return;
  circuitWarned = true;
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[velog-web] Redis unavailable; failing open (${message})`);
}

async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Redis command timed out")), COMMAND_TIMEOUT_MS);
  });
  work.then(
    () => clearTimeout(timer),
    () => clearTimeout(timer),
  );
  try {
    return await Promise.race([work, timeout]);
  } catch (error) {
    tripCircuit(error);
    throw error;
  }
}

function wrap(client: RedisClient): RedisCommandClient {
  return {
    async get(key) {
      const value = await withTimeout(client.get(key));
      circuitWarned = false;
      return value;
    },
    async set(key, value, ttlSeconds) {
      const ttl = Math.max(1, Math.trunc(ttlSeconds));
      await withTimeout(client.set(key, value, "EX", ttl));
      circuitWarned = false;
    },
    async incr(key) {
      const value = await withTimeout(client.incr(key));
      circuitWarned = false;
      return value;
    },
    async expire(key, seconds) {
      const value = await withTimeout(client.expire(key, Math.max(1, Math.trunc(seconds))));
      circuitWarned = false;
      return value;
    },
    async ttl(key) {
      const value = await withTimeout(client.ttl(key));
      circuitWarned = false;
      return value;
    },
  };
}

/**
 * Shared Bun Redis client. Null when Redis is not configured, the circuit is open, or setup fails.
 * Callers must catch command errors and continue the request.
 */
export function getSharedRedis(env: EnvLike): RedisCommandClient | null {
  const url = resolveRedisUrl(env);
  if (!url) return null;
  if (Date.now() < circuitOpenUntil) return null;
  try {
    if (!singleton || singleton.url !== url) {
      if (singleton) {
        ignoreClose = true;
        try {
          singleton.client.close();
        } catch {
          // Closing a broken client must not take down the process.
        }
        ignoreClose = false;
      }
      const client = new RedisClient(url, {
        connectionTimeout: COMMAND_TIMEOUT_MS,
        autoReconnect: true,
        maxRetries: 1,
        enableOfflineQueue: true,
      });
      client.onclose = () => {
        if (ignoreClose) return;
        if (singleton?.client !== client) return;
        tripCircuit(new Error("Redis connection closed"));
      };
      singleton = { url, client };
    }
    return wrap(singleton.client);
  } catch (error) {
    tripCircuit(error);
    return null;
  }
}
