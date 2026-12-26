import type { EnvLike } from "./redisClient";

export type CrawlerFeed = { url: string; format: "json" | "sail"; agents?: string[] };

// A single !CC exempts only that country. Unknown GeoIP results must still be challenged.
export function isCountryExclusion(value: string): boolean {
  return /^![A-Z]{2}$/.test(value) && value !== "!XX" && value !== "!ZZ";
}

const numeric = [
  "TURNSTILE_GATE_TTL_SECONDS", "RATE_LIMIT_WINDOW_SECONDS", "RATE_LIMIT_MAX_REQUESTS",
  "RATE_LIMIT_STRIKE_LIMIT", "RATE_LIMIT_STRIKE_WINDOW_SECONDS", "RATE_LIMIT_BLOCK_SECONDS",
  "CRAWLER_REFRESH_SECONDS", "CRAWLER_RETRY_SECONDS", "CRAWLER_MAX_AGE_SECONDS",
] as const;

function validateFeeds(value: unknown): CrawlerFeed[] {
  if (!Array.isArray(value)) throw Error();
  const seen = new Set<string>();
  for (const feed of value) {
    const { url, format, agents } = feed;
    if (Object.keys(feed).some(key => !["url", "format", "agents"].includes(key))) throw Error();
    const target = new URL(url);
    if (typeof url !== "string" || target.protocol !== "https:" || target.username || target.password) throw Error();
    if (format !== "json" && format !== "sail") throw Error();
    if (format === "json" && agents === undefined) continue;
    if (!Array.isArray(agents) || !agents.length) throw Error();
    for (const agent of agents) {
      if (typeof agent !== "string" || !/^[a-z0-9._-]+$/.test(agent) || seen.has(agent)) throw Error();
      seen.add(agent);
    }
  }
  return value;
}

// Only import known fields. A policy must never override credentials, proxy trust or gate mode.
export function trafficPolicy(env: EnvLike) {
  if (env.TRAFFIC_POLICY === undefined) {
    if (env.NODE_ENV === "production" && env.TURNSTILE_GATE_MODE?.trim().toLowerCase() === "enforce") {
      throw new Error("Production enforcement requires TRAFFIC_POLICY");
    }
    return { env, feeds: [] as CrawlerFeed[] };
  }
  try {
    const policy = JSON.parse(env.TRAFFIC_POLICY);
    const result: EnvLike = { ...env };
    delete result.TRAFFIC_POLICY;
    if (Object.keys(policy).length !== numeric.length + 3) throw Error();
    for (const key of numeric) {
      const n = policy[key];
      if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) throw Error();
      result[key] = String(n);
    }
    if (policy.RATE_LIMIT_STRIKE_LIMIT < 2 || policy.CRAWLER_REFRESH_SECONDS > policy.CRAWLER_MAX_AGE_SECONDS ||
        policy.TURNSTILE_GATE_TTL_SECONDS < 300 || policy.TURNSTILE_GATE_TTL_SECONDS > 604800) throw Error();
    for (const key of ["TURNSTILE_GATE_COUNTRIES", "RATE_LIMIT_EXEMPT_COUNTRIES"]) {
      const codes = policy[key];
      if (typeof codes !== "string") throw Error();
      const special = key === "TURNSTILE_GATE_COUNTRIES"
        ? codes === "*" || isCountryExclusion(codes)
        : codes === "";
      if (!special && !/^[A-Z]{2}(,[A-Z]{2})*$/.test(codes)) throw Error();
      result[key] = codes;
    }
    return { env: result, feeds: validateFeeds(policy.CRAWLER_FEEDS) };
  } catch {
    // JSON and URL parser errors can include the original input.
    throw new Error("Invalid TRAFFIC_POLICY");
  }
}
