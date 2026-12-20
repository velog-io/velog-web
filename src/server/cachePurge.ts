import { createHash, timingSafeEqual } from "node:crypto";
import { createRedisProvider, type EnvLike, type RedisCommandClient } from "./redisClient";
import { ssrCachePrefix } from "./ssrCache";

type PurgeRedis = Pick<RedisCommandClient, "send">;
export type CachePurgeOptions = {
  env?: EnvLike;
  redisProvider?: (env: EnvLike) => PurgeRedis | null;
};

const BATCH_SIZE = 200;
// Keep slow SCAN/DEL batches and their circuit breaker isolated from SSR and rate limiting.
const getPurgeRedis = createRedisProvider({ timeoutMs: 5000 });

function json(status: number, body: object) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Type": "application/json",
  });
  if (status === 405) headers.set("Allow", "POST");
  return Response.json(body, { status, headers });
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

type Scope = { scope: "all" } | { scope: "paths"; paths: string[] };

function parseScope(raw: string): Scope | null {
  if (raw === "") return { scope: "all" };
  const body = JSON.parse(raw);
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1) return null;
  if (body.all === true) return { scope: "all" };
  if (!Array.isArray(body.paths) || !body.paths.length) return null;

  const paths = new Set<string>();
  for (const value of body.paths) {
    if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
        value.startsWith("/\\") || /[#\u0000-\u001f\u007f]/.test(value)) return null;
    // Encode Unicode as in URL.pathname, preserving literal backslashes in the path.
    const url = new URL("cache://local" + value);
    paths.add(url.pathname);
  }
  return { scope: "paths", paths: [...paths] };
}

async function remove(redis: PurgeRedis, keys: string[]) {
  const count = await redis.send("DEL", keys);
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new Error("Invalid DEL reply");
  return count;
}

async function purgePrefix(redis: PurgeRedis, prefix: string) {
  // Escape the namespace and literal query separator too. Redis '?' matches any byte.
  const pattern = prefix.replace(/[*?[\]\\]/g, "\\$&") + "*";
  let cursor = "0";
  let deleted = 0;
  do {
    const page = await redis.send("SCAN", [cursor, "MATCH", pattern, "COUNT", String(BATCH_SIZE)]);
    if (!Array.isArray(page) || page.length !== 2 || typeof page[0] !== "string" ||
        !/^\d+$/.test(page[0]) || !Array.isArray(page[1])) throw new Error("Invalid SCAN reply");
    cursor = page[0];
    const keys = page[1].filter((key: string) => key.startsWith(prefix));
    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
      deleted += await remove(redis, keys.slice(i, i + BATCH_SIZE));
    }
  } while (cursor !== "0");
  return deleted;
}

export async function handleCachePurge(
  request: Request,
  { env = process.env, redisProvider = getPurgeRedis }: CachePurgeOptions = {},
): Promise<Response> {
  if (request.method !== "POST") return json(405, { ok: false, error: "method not allowed" });
  const secret = env.CACHE_PURGE_API_KEY?.trim();
  if (!secret) return json(503, { ok: false, error: "cache purge disabled" });
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const expected = digest(secret);
  if (![bearer, request.headers.get("x-cache-purge-key")].some(key => key && timingSafeEqual(digest(key), expected))) {
    return json(401, { ok: false, error: "unauthorized" });
  }

  const target = await request.text().then(parseScope).catch(() => null);
  if (!target) return json(400, { ok: false, error: "invalid purge request" });

  try {
    const redis = redisProvider(env);
    if (!redis) return json(503, { ok: false, error: "redis unavailable" });
    const prefix = ssrCachePrefix(env);
    let deleted = 0;
    if (target.scope === "all") {
      deleted = await purgePrefix(redis, prefix);
    } else {
      for (const path of target.paths) {
        const key = prefix + path;
        deleted += await remove(redis, [key]);
        deleted += await purgePrefix(redis, key + "?");
      }
    }
    return json(200, { ok: true, ...target, deleted });
  } catch {
    return json(503, { ok: false, error: "redis unavailable" });
  }
}
