import { prefersMarkdown } from "./geoEndpoints";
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

export function ssrCachePrefix(env: EnvLike): string {
  const namespace = env.SSR_CACHE_NAMESPACE?.trim() || env.NODE_ENV?.trim() || "development";
  return `velog-web:${namespace}:ssr:v1:`;
}

export function ssrCacheKey(url: URL, env: EnvLike = {}): string {
  const params = new URLSearchParams(url.search);
  params.sort(); // Stable for repeated names.
  return `${ssrCachePrefix(env)}${url.pathname}${params.size ? "?" + params : ""}`;
}

export function isSsrBypassPath(pathname: string): boolean {
  if (pathname.endsWith(".md")) return true;
  if (pathname === "/healthz" || pathname === "/ads.txt" || pathname === "/robots.txt" || pathname === "/llms.txt") return true;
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

const MAX_ENTRY_BYTES = 1024 * 1024;

// Unknown headers may signal personalization or carry required security policy.
// Refuse the entry rather than silently dropping them on HIT.
const CACHE_HEADERS = new Set([
  "content-type", "content-language", "cache-control", "vary", "etag", "last-modified",
  "link", "content-security-policy", "content-security-policy-report-only", "referrer-policy",
  "strict-transport-security", "x-content-type-options", "x-frame-options", "permissions-policy",
  "cross-origin-opener-policy", "cross-origin-resource-policy", "cross-origin-embedder-policy",
  "cross-origin-opener-policy-report-only", "cross-origin-embedder-policy-report-only",
  "x-robots-tag",
]);

function freshness(headers: Headers, limit: number): number {
  const control = headers.get("cache-control") ?? "";
  if (/\b(?:no-store|private|no-cache)\b/i.test(control)) return 0;
  for (const directive of control.split(",")) {
    if (!/^\s*(?:s-maxage|max-age)\b/i.test(directive)) continue;
    const match = directive.match(/=\s*"?(\d+)"?\s*$/);
    if (!match) return 0;
    limit = Math.min(limit, Number(match[1]));
  }
  return limit;
}

function supportedHeaders(headers: Headers): boolean {
  if (!/^text\/html(?:\s*;|$)/i.test(headers.get("content-type") ?? "")) return false;
  for (const [name, value] of headers) {
    if (!CACHE_HEADERS.has(name)) return false;
    if (name.startsWith("content-security-policy") && /'nonce-/i.test(value)) return false;
  }
  // The cached representation is always unencoded. Other variants need separate keys.
  const vary = headers.get("vary");
  return !vary || vary.trim().toLowerCase() === "accept-encoding";
}

function readHit(value: string, head: boolean, env: EnvLike): Response | null {
  if (Buffer.byteLength(value) > MAX_ENTRY_BYTES) return null;
  try {
    const entry = JSON.parse(value);
    if (entry.version !== 1 || typeof entry.body !== "string" || !Array.isArray(entry.headers)) return null;
    const headers = new Headers(entry.headers);
    if (!supportedHeaders(headers) || !Number.isFinite(entry.created)) return null;
    const age = Math.floor((Date.now() - entry.created) / 1000);
    if (age < 0 || age >= freshness(headers, cacheTtl(env))) return null;
    const bytes = Buffer.from(entry.body, "base64");
    if (!bytes.length || bytes.toString("base64") !== entry.body) return null;
    headers.set("Age", String(age));
    headers.set("Content-Length", String(bytes.length));
    headers.set("X-Velog-Cache", "HIT");
    return new Response(head ? null : bytes, { headers });
  } catch {
    return null;
  }
}

function streamAndCache(request: Request, response: Response, store: SsrCacheStore, key: string, env: EnvLike): Response {
  const length = response.headers.has("content-length") ? Number(response.headers.get("content-length")) : null;
  if (length !== null && length > MAX_ENTRY_BYTES) {
    return withCacheHeader(request, response, "BYPASS");
  }
  // Strip only from stored metadata. The HTTP runtime supplies fresh transport
  // headers and readHit computes Content-Length from the actual bytes.
  const storedHeaders = new Headers(response.headers);
  storedHeaders.delete("date");
  storedHeaders.delete("transfer-encoding");
  storedHeaders.delete("content-length");
  const ttl = freshness(storedHeaders, cacheTtl(env));
  if (request.method === "HEAD" || !response.body || response.status !== 200 || !ttl || !supportedHeaders(storedHeaders)) {
    return withCacheHeader(request, response, "MISS");
  }
  const created = Date.now();
  // Tap the downstream stream so backpressure and cancellation reach SSR. Only
  // a successful flush can publish an entry. Redis never delays the last byte.
  let buffer: Buffer | null = Buffer.alloc(0);
  let size = 0;
  const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > MAX_ENTRY_BYTES) buffer = null;
      if (buffer) {
        if (size > buffer.length) {
          const larger = Buffer.allocUnsafe(Math.min(MAX_ENTRY_BYTES, Math.max(size, buffer.length * 2, 4096)));
          buffer.copy(larger, 0, 0, size - chunk.byteLength);
          buffer = larger;
        }
        buffer.set(chunk, size - chunk.byteLength);
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (!buffer || !size || (length !== null && size !== length)) return;
      const remaining = ttl - Math.floor((Date.now() - created) / 1000);
      if (remaining <= 0) return;
      const body = buffer.subarray(0, size).toString("base64");
      const entry = JSON.stringify({ version: 1, headers: [...storedHeaders], created, body });
      if (Buffer.byteLength(entry) > MAX_ENTRY_BYTES) return;
      void Promise.resolve().then(() => store.set(key, entry, remaining)).catch((error) => {
        console.warn("[velog-web] SSR cache write failed", error instanceof Error ? error.message : error);
      });
    },
  }));
  const miss = new Response(stream, response);
  miss.headers.set("X-Velog-Cache", "MISS");
  return miss;
}

function withCacheHeader(request: Request, response: Response, value: CacheHeader): Response {
  if (request.method !== "HEAD") {
    try {
      response.headers.set("X-Velog-Cache", value);
      return response;
    } catch {
      // Fetch and redirect responses can have immutable headers.
    }
  }
  const headers = new Headers(response.headers);
  headers.set("X-Velog-Cache", value);
  const cookies = readSetCookies(response.headers);
  if (cookies.length > 0) {
    headers.delete("set-cookie");
    for (const cookie of cookies) headers.append("set-cookie", cookie);
  }
  const head = request.method === "HEAD";
  if (head) void response.body?.cancel().catch(() => {});
  return new Response(head ? null : response.body, {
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
  if (!freshness(request.headers, 86400)) return false;
  if (request.headers.has("authorization") || request.headers.has("proxy-authorization")) return false;
  if (hasSessionCookie(request.headers.get("cookie"))) return false;
  if (isSsrBypassPath(url.pathname) || prefersMarkdown(request.headers.get("accept"))) return false;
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
    return withCacheHeader(request, await next(), "BYPASS");
  }

  const url = new URL(request.url);
  if (!requestEligible(request, url)) {
    return withCacheHeader(request, await next(), "BYPASS");
  }

  const key = ssrCacheKey(url, env);
  let cached: string | null = null;
  try {
    cached = await store.get(key);
  } catch (error) {
    console.warn("[velog-web] SSR cache read failed; failing open", error instanceof Error ? error.message : error);
    cached = null;
  }
  if (cached != null) {
    const hit = readHit(cached, request.method === "HEAD", env);
    if (hit) return hit;
  }
  return streamAndCache(request, await next(), store, key, env);
}
