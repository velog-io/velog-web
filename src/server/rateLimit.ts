import { isIP } from "node:net";
import { getSharedRedis, resolveRedisUrl, type EnvLike } from "./redisClient";
import { createMemoryRateLimitStore, createRedisRateLimitStore, type RateLimitStore } from "./rateLimitStore";
import { renderRateLimitBlock } from "./rateLimitBlock";

export type { EnvLike };
export { createMemoryRateLimitStore, createRedisRateLimitStore, type RateLimitStore };

export type RateLimitDecision =
  | { limited: true; response: Response; blocked: boolean; challenge?: string }
  | { limited: false; headers?: Record<string, string> };

export type RateLimitOptions = {
  env?: EnvLike;
  store?: RateLimitStore;
  redisProvider?: typeof getSharedRedis;
  lookupCountry?: (ip: string) => string | null;
  now?: () => number;
};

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

export function rateLimitIp(request: Request, env: EnvLike): string {
  const hops = env.RATE_LIMIT_TRUSTED_HOPS?.trim() === "0" ? 0 : parsePositiveInt(env.RATE_LIMIT_TRUSTED_HOPS, 1);
  return resolveClientIp(request, hops);
}

export function isRateLimitBypassPath(pathname: string): boolean {
  if (pathname === "/healthz" || pathname === "/ads.txt") return true;
  if (pathname === "/assets" || pathname.startsWith("/assets/")) return true;
  if (pathname === "/favicons" || pathname.startsWith("/favicons/")) return true;
  if (pathname.startsWith("/favicon")) return true;
  return false;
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

export async function applyRateLimit(
  request: Request,
  options: RateLimitOptions = {},
  { proof, inspect = false, api = false, enforce = false }: {
    proof?: string; inspect?: boolean; api?: boolean; enforce?: boolean;
  } = {},
): Promise<RateLimitDecision> {
  const env = options.env ?? process.env;
  if (!parseBool(env.RATE_LIMIT_ENABLED, env.NODE_ENV === "production" && enforce)) return { limited: false };
  const url = new URL(request.url);
  if (isRateLimitBypassPath(url.pathname)) return { limited: false };

  const windowSeconds = parsePositiveInt(env.RATE_LIMIT_WINDOW_SECONDS, 60);
  // Allow 44 views. The 45th view in the rolling window requires verification.
  const max = parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 44);
  const nowMs = options.now?.() ?? Date.now();
  const ip = rateLimitIp(request, env);
  if (ip === "unknown") return { limited: false };
  const store = options.store ?? defaultStore(env, options.redisProvider);
  if (!store) return { limited: false };
  let result;
  let country = "";
  try {
    country = options.lookupCountry?.(ip)?.toUpperCase() ?? "";
    const foreign = /^[A-Z]{2}$/.test(country) && !["KR", "XX", "ZZ"].includes(country);
    result = await store.check({ ip, proof, windowSeconds, max, inspect, enforce, foreign }, nowMs);
    if (result.wouldBlock) {
      console.info("[velog-web] rate_limit_would_block country=" + (country === "KR" ? "KR" : "unknown"));
    }
  } catch (error) {
    console.warn("[velog-web] rate limit failed open", error instanceof Error ? error.message : error);
    return { limited: false };
  }

  const { count, resetAt, blocked = false, challenge } = result;
  const headers = rateLimitHeaders(max, count, resetAt);
  if (!blocked && !challenge) return inspect ? { limited: false } : { limited: false, headers };

  const retryAfter = Math.max(1, resetAt - Math.ceil(nowMs / 1000));
  let body = "Too Many Requests";
  let contentType = "text/plain; charset=utf-8";
  if (blocked && api) {
    body = JSON.stringify({ errors: [{ message: body, extensions: { code: "RATE_LIMIT_BLOCKED", retryAfter } }] });
    contentType = "application/json; charset=utf-8";
  } else if (blocked) {
    body = renderRateLimitBlock(country);
    contentType = "text/html; charset=utf-8";
  }
  return {
    limited: true, blocked, challenge,
    response: new Response(request.method === "HEAD" ? null : body, {
      status: 429,
      headers: {
        ...headers,
        "X-RateLimit-Remaining": "0",
        "Content-Type": contentType,
        "Retry-After": String(retryAfter),
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    }),
  };
}
