import { getSharedRedis, type EnvLike } from "./redisClient";

export type { EnvLike };

export interface SsrCacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export type CacheHeader = "HIT" | "MISS" | "BYPASS";

export type SsrCacheOptions = {
  env?: EnvLike;
  store?: SsrCacheStore | null;
};

const BYPASS_ROOTS = [
  "/write",
  "/saves",
  "/lists",
  "/notifications",
  "/setting",
  "/post-stats",
  "/register",
  "/email-login",
  "/email-change",
  "/proxy",
  "/api",
  "/assets",
  "/__challenge",
];

const SESSION_COOKIES = ["access_token", "refresh_token"];

export function createRedisSsrStore(env: EnvLike): SsrCacheStore | null {
  const redis = getSharedRedis(env);
  if (!redis) return null;
  return {
    get(key) {
      return redis.get(key);
    },
    async set(key, value, ttlSeconds) {
      await redis.set(key, value, ttlSeconds);
    },
  };
}

export function ssrCacheKey(url: URL): string {
  const pairs = [...url.searchParams.entries()];
  pairs.sort((left, right) => {
    if (left[0] === right[0]) {
      if (left[1] === right[1]) return 0;
      return left[1] < right[1] ? -1 : 1;
    }
    return left[0] < right[0] ? -1 : 1;
  });
  const search = pairs.length
    ? `?${pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&")}`
    : "";
  return `ssr:${url.pathname}${search}`;
}

export function isSsrBypassPath(pathname: string): boolean {
  if (pathname === "/healthz" || pathname === "/ads.txt") return true;
  return BYPASS_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    const name = (index === -1 ? part : part.slice(0, index)).trim();
    if (SESSION_COOKIES.includes(name)) return true;
  }
  return false;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function cacheTtl(env: EnvLike): number {
  const raw = env.SSR_CACHE_TTL_SECONDS;
  if (raw == null || raw.trim() === "") return 60;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 60;
  return Math.min(86_400, Math.max(1, Math.trunc(parsed)));
}

function cacheControlBlocksStore(value: string | null): boolean {
  if (!value) return false;
  return /\bno-store\b/i.test(value) || /\bprivate\b/i.test(value);
}

function hasSetCookie(headers: Headers): boolean {
  if (typeof headers.getSetCookie === "function" && headers.getSetCookie().length > 0) return true;
  return headers.has("set-cookie");
}

function isCacheableResponse(response: Response): boolean {
  if (response.status !== 200) return false;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html")) return false;
  if (hasSetCookie(response.headers)) return false;
  if (cacheControlBlocksStore(response.headers.get("cache-control"))) return false;
  return true;
}

function withCacheHeader(response: Response, value: CacheHeader): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Velog-Cache", value);
  const cookies = readSetCookies(response.headers);
  if (cookies.length > 0) {
    headers.delete("set-cookie");
    for (const cookie of cookies) headers.append("set-cookie", cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function readSetCookies(headers: Headers): string[] {
  const reader = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof reader.getSetCookie === "function") return reader.getSetCookie();
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function requestEligible(request: Request, url: URL): boolean {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  if (hasSessionCookie(request.headers.get("cookie"))) return false;
  if (isSsrBypassPath(url.pathname)) return false;
  return true;
}

export async function applySsrCache(
  request: Request,
  next: () => Promise<Response>,
  options: SsrCacheOptions = {},
): Promise<Response> {
  const env = options.env ?? process.env;
  const store = options.store !== undefined ? options.store : createRedisSsrStore(env);
  const enabled = Boolean(store) && parseBool(env.SSR_CACHE_ENABLED, true);
  if (!enabled || !store) {
    return withCacheHeader(await next(), "BYPASS");
  }

  const url = new URL(request.url);
  if (!requestEligible(request, url)) {
    return withCacheHeader(await next(), "BYPASS");
  }

  const key = ssrCacheKey(url);
  let cached: string | null = null;
  try {
    cached = await store.get(key);
  } catch (error) {
    console.warn("[velog-web] SSR cache read failed; failing open", error instanceof Error ? error.message : error);
    cached = null;
  }
  if (cached != null) {
    const headers = new Headers({
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(cached)),
      "X-Velog-Cache": "HIT",
    });
    return new Response(request.method.toUpperCase() === "HEAD" ? null : cached, { status: 200, headers });
  }

  const response = await next();
  if (request.method.toUpperCase() !== "GET" || !isCacheableResponse(response)) {
    return withCacheHeader(response, "MISS");
  }

  let body = "";
  try {
    body = await response.clone().text();
  } catch {
    return withCacheHeader(response, "MISS");
  }
  if (body.length > 0) {
    try {
      await store.set(key, body, cacheTtl(env));
    } catch (error) {
      console.warn("[velog-web] SSR cache write failed; failing open", error instanceof Error ? error.message : error);
    }
  }
  return withCacheHeader(response, "MISS");
}
