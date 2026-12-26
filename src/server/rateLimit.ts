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
  { proof, inspect = false, api = false, enforce = false, preview = false }: {
    proof?: string; inspect?: boolean; api?: boolean; enforce?: boolean; preview?: boolean;
  } = {},
): Promise<RateLimitDecision> {
  const env = options.env ?? process.env;
  if (!parseBool(env.RATE_LIMIT_ENABLED, env.NODE_ENV === "production" && enforce)) return { limited: false };
  const url = new URL(request.url);
  if (isRateLimitBypassPath(url.pathname)) return { limited: false };

  const windowSeconds = parsePositiveInt(env.RATE_LIMIT_WINDOW_SECONDS, 90);
  const max = parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 100);
  const nowMs = options.now?.() ?? Date.now();
  const ip = rateLimitIp(request, env);
  if (ip === "unknown") return { limited: false };
  const store = options.store ?? defaultStore(env, options.redisProvider);
  if (!store) return { limited: false };
  let result;
  let country = "";
  try {
    country = options.lookupCountry?.(ip)?.toUpperCase() ?? "";
    const exempt = env.RATE_LIMIT_EXEMPT_COUNTRIES?.split(",") ?? [];
    const blockEligible = /^[A-Z]{2}$/.test(country) && !["XX", "ZZ", ...exempt].includes(country);
    result = await store.check({
      // Preview limits are observational. Never create or clear a browser challenge or ban.
      ip: preview ? 'preview:' + ip : ip, proof, windowSeconds, max, inspect, enforce: enforce && !preview, blockEligible,
      strikeLimit: Math.max(2, parsePositiveInt(env.RATE_LIMIT_STRIKE_LIMIT, 3)),
      strikeWindowMs: parsePositiveInt(env.RATE_LIMIT_STRIKE_WINDOW_SECONDS, 600) * 1000,
      blockMs: parsePositiveInt(env.RATE_LIMIT_BLOCK_SECONDS, 1800) * 1000,
    }, nowMs);
    if (result.wouldBlock && !preview) console.info("[velog-web] rate_limit_would_block");
  } catch (error) {
    console.warn("[velog-web] rate limit failed open", error instanceof Error ? error.message : error);
    return { limited: false };
  }

  const { count, resetAt, blocked = false, challenge } = result;
  const disclose = env.NODE_ENV !== "production" && env.RATE_LIMIT_DEBUG === "true";
  const headers = disclose ? rateLimitHeaders(max, count, resetAt) : undefined;
  if (!blocked && !challenge) return inspect ? { limited: false } : { limited: false, headers };

  // Waiting cannot clear an enforced verification challenge.
  const retryAfter = blocked ? result.retryAfter
    : disclose && !enforce ? Math.max(1, resetAt - Math.ceil(nowMs / 1000)) : undefined;
  let body = "Too Many Requests";
  let contentType = "text/plain; charset=utf-8";
  if (blocked && api) {
    body = JSON.stringify({ errors: [{ message: body, extensions: { code: "RATE_LIMIT_BLOCKED" } }] });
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
        ...(disclose ? { "X-RateLimit-Remaining": "0" } : {}),
        ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    }),
  };
}
