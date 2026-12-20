import { isIP } from "node:net";
import { getSharedRedis, resolveRedisUrl, type EnvLike } from "./redisClient";

export type { EnvLike };

export type RateLimitResult = {
  count: number;
  resetAt: number;
};

export interface RateLimitStore {
  increment(key: string, windowSeconds: number, nowMs: number): Promise<RateLimitResult>;
}

export type RateLimitDecision =
  | { limited: true; response: Response }
  | { limited: false; headers?: Record<string, string> };

export type RateLimitOptions = {
  env?: EnvLike;
  store?: RateLimitStore;
  redisProvider?: typeof getSharedRedis;
  now?: () => number;
};

type MemoryEntry = { count: number; resetAt: number };

const MEMORY_MAX_KEYS = 10_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (value == null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.trunc(parsed));
}

function isIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

export function normalizeIp(ip: string): string {
  const trimmed = ip.trim().replace(/^\[|\]$/g, "");
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const mapped = lower.slice("::ffff:".length);
    if (isIpv4(mapped)) return mapped;
  }
  return trimmed.includes(":") ? lower : trimmed;
}

/** Rightmost Nth X-Forwarded-For hop. trustedHops is clamped to 1..10. */
export function extractClientIp(forwardedFor: string | null | undefined, trustedHops: number): string {
  const hops = clamp(Number.isFinite(trustedHops) ? Math.trunc(trustedHops) : 1, 1, 10);
  if (!forwardedFor) return "unknown";
  const parts = forwardedFor.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return "unknown";
  const index = Math.max(0, parts.length - hops);
  return normalizeIp(parts[index] ?? "unknown");
}

export function resolveClientIp(request: Request & { ip?: string }, trustedHops: number): string {
  if (trustedHops > 0) {
    const forwarded = extractClientIp(request.headers.get("x-forwarded-for"), trustedHops);
    if (isIP(forwarded)) return forwarded;
  }
  const peer = normalizeIp(request.ip ?? "");
  return isIP(peer) ? peer : "unknown";
}

export function isRateLimitBypassPath(pathname: string): boolean {
  if (pathname === "/healthz" || pathname === "/ads.txt") return true;
  if (pathname === "/assets" || pathname.startsWith("/assets/")) return true;
  if (pathname === "/favicons" || pathname.startsWith("/favicons/")) return true;
  if (pathname.startsWith("/favicon")) return true;
  return false;
}

export function createMemoryRateLimitStore(maxKeys = MEMORY_MAX_KEYS): RateLimitStore {
  const entries = new Map<string, MemoryEntry>();
  return {
    async increment(key, windowSeconds, nowMs) {
      const nowSec = Math.floor(nowMs / 1000);
      const current = entries.get(key);
      if (current && current.resetAt > nowSec) {
        current.count += 1;
        return { count: current.count, resetAt: current.resetAt };
      }
      if (current) entries.delete(key);
      // Fixed windows expire in insertion order. Only one slot is needed.
      if (entries.size >= maxKeys) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      const resetAt = nowSec + windowSeconds;
      entries.set(key, { count: 1, resetAt });
      return { count: 1, resetAt };
    },
  };
}

export function createRedisRateLimitStore(env: EnvLike, provider = getSharedRedis): RateLimitStore | null {
  const redis = provider(env);
  if (!redis) return null;
  return {
    async increment(key, windowSeconds, nowMs) {
      const [count, ttl] = await redis.incrementWindow(key, windowSeconds);
      const resetAt = Math.floor(nowMs / 1000) + Math.max(1, ttl);
      return { count, resetAt };
    },
  };
}

let memoryFallback: RateLimitStore | null = null;

function defaultStore(env: EnvLike, provider = getSharedRedis): RateLimitStore | null {
  if (resolveRedisUrl(env)) return createRedisRateLimitStore(env, provider);
  return memoryFallback ??= createMemoryRateLimitStore();
}

function rateLimitHeaders(max: number, count: number, resetAt: number): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(max),
    "X-RateLimit-Remaining": String(Math.max(0, max - count)),
    "X-RateLimit-Reset": String(resetAt),
  };
}

export async function applyRateLimit(request: Request, options: RateLimitOptions = {}): Promise<RateLimitDecision> {
  const env = options.env ?? process.env;
  if (!parseBool(env.RATE_LIMIT_ENABLED, false)) return { limited: false };
  const url = new URL(request.url);
  if (isRateLimitBypassPath(url.pathname)) return { limited: false };

  const windowSeconds = parsePositiveInt(env.RATE_LIMIT_WINDOW_SECONDS, 60);
  const max = parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 120);
  const trustedHops = env.RATE_LIMIT_TRUSTED_HOPS?.trim() === "0" ? 0 : parsePositiveInt(env.RATE_LIMIT_TRUSTED_HOPS, 1);
  const nowMs = options.now?.() ?? Date.now();
  const ip = resolveClientIp(request, trustedHops);
  if (ip === "unknown") return { limited: false };
  const store = options.store ?? defaultStore(env, options.redisProvider);
  if (!store) return { limited: false };
  let result: RateLimitResult;
  try {
    result = await store.increment(`rl:${ip}`, windowSeconds, nowMs);
  } catch (error) {
    console.warn("[velog-web] rate limit failed open", error instanceof Error ? error.message : error);
    return { limited: false };
  }

  const headers = rateLimitHeaders(max, result.count, result.resetAt);
  if (result.count <= max) return { limited: false, headers };

  const retryAfter = Math.max(1, result.resetAt - Math.floor(nowMs / 1000));
  return {
    limited: true,
    response: new Response(request.method === "HEAD" ? null : "Too Many Requests", {
      status: 429,
      headers: {
        ...headers,
        "X-RateLimit-Remaining": "0",
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": String(retryAfter),
        "Cache-Control": "private, no-store",
      },
    }),
  };
}
