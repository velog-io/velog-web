import { TOML } from "bun";
import { BlockList, isIP } from "node:net";
import type { FetchLike } from "./turnstileGate";
import type { CrawlerFeed } from "./trafficPolicy";
import type { EnvLike } from "./redisClient";

type Timings = { refresh: number; retry: number; maxAge: number };

function addPrefix(ranges: BlockList, prefix: string, family: 4 | 6, allowHost = false) {
  const width = family === 6 ? 128 : 32;
  const [address, bits = allowHost ? String(width) : "", extra] = prefix.split("/");
  if (isIP(address) !== family || extra !== undefined || !/^[1-9]\d*$/.test(bits) || Number(bits) > width) {
    throw new Error("Invalid crawler prefix");
  }
  ranges.addSubnet(address, Number(bits), family === 6 ? "ipv6" : "ipv4");
}

async function jsonRanges(response: Response, maxAge: number) {
  const { prefixes } = await response.json() as {
    prefixes: Array<{ ipv4Prefix?: string; ipv6Prefix?: string }>;
  };
  if (!Array.isArray(prefixes) || !prefixes.length) throw new Error("Empty crawler ranges");
  const ranges = new BlockList();
  for (const { ipv4Prefix, ipv6Prefix } of prefixes) {
    if (ipv4Prefix !== undefined && ipv6Prefix === undefined) addPrefix(ranges, ipv4Prefix, 4);
    else if (ipv6Prefix !== undefined && ipv4Prefix === undefined) addPrefix(ranges, ipv6Prefix, 6);
    else throw new Error("Invalid crawler prefix");
  }
  return { ranges, maxAge };
}

async function serviceRanges(response: Response, agents: string[], maxAge: number) {
  const { expires_after, prefix_sets, services } = TOML.parse(await response.text()) as {
    expires_after: number;
    prefix_sets: Array<{ name: string; ipv4_prefixes?: string[]; ipv6_prefixes?: string[] }>;
    services: Array<{ name: string; prefix_sets: string[] }>;
  };
  if (!Number.isSafeInteger(expires_after) || expires_after <= 0) throw new Error("Invalid SAIL expiry");
  const sets = new Map(prefix_sets.map(set => [set.name, set]));
  const ranges = new Map<string, BlockList>();
  for (const service of services) {
    const agent = service.name.toLowerCase();
    if (!agents.includes(agent)) continue;
    if (!Array.isArray(service.prefix_sets) || !service.prefix_sets.length || ranges.has(agent)) {
      throw new Error("Invalid SAIL service");
    }
    const list = new BlockList();
    for (const name of service.prefix_sets) {
      const set = sets.get(name);
      if (!set) throw new Error("Unknown SAIL prefix set");
      for (const ip of set.ipv4_prefixes ?? []) addPrefix(list, ip, 4, true);
      for (const ip of set.ipv6_prefixes ?? []) addPrefix(list, ip, 6, true);
    }
    ranges.set(agent, list);
  }
  if (!ranges.size) throw new Error("Missing crawler services");
  return { ranges, maxAge: Math.min(expires_after * 1000, maxAge) };
}

// Cache each feed independently and share an in-flight refresh between requests.
function rangeCache<T>(
  url: string, parse: (response: Response) => Promise<{ ranges: T; maxAge: number }>,
  fetchImpl: FetchLike, now: () => number, timings: Timings,
) {
  let ranges: T | undefined;
  let validUntil = 0;
  let retryAt = 0;
  let pending: Promise<void> | undefined;

  async function refresh() {
    try {
      const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(2000) });
      if (!response.ok) throw new Error("Crawler ranges unavailable");
      const next = await parse(response);
      ranges = next.ranges;
      validUntil = now() + next.maxAge;
      retryAt = Math.min(validUntil, now() + timings.refresh);
    } catch {
      retryAt = now() + timings.retry;
      console.warn("[velog-web] Crawler range refresh failed");
    }
  }

  return async () => {
    if (now() >= retryAt) {
      pending ??= refresh().finally(() => { pending = undefined; });
      await pending;
    }
    return now() < validUntil ? ranges : undefined;
  };
}

export function createCrawlerLookup(
  feeds: CrawlerFeed[], env: EnvLike, fetchImpl: FetchLike = fetch, now = Date.now,
) {
  const timings = {
    refresh: Number(env.CRAWLER_REFRESH_SECONDS) * 1000,
    retry: Number(env.CRAWLER_RETRY_SECONDS) * 1000,
    maxAge: Number(env.CRAWLER_MAX_AGE_SECONDS) * 1000,
  };
  type Load = () => Promise<BlockList | undefined>;
  const ipOnly: Load[] = [];
  const agents = new Map<string, Load>();
  for (const { url, format, agents: tokens = [] } of feeds) {
    if (format === "sail") {
      const load = rangeCache(url, res => serviceRanges(res, tokens, timings.maxAge), fetchImpl, now, timings);
      for (const token of tokens) agents.set(token, async () => (await load())?.get(token));
    } else {
      const load = rangeCache(url, res => jsonRanges(res, timings.maxAge), fetchImpl, now, timings);
      if (!tokens.length) ipOnly.push(load);
      for (const token of tokens) agents.set(token, async () => load());
    }
  }

  return async (request: Request, ip: string) => {
    const family = isIP(ip);
    if (!family) return false;
    const type = family === 6 ? "ipv6" : "ipv4";
    const ua = request.headers.get("user-agent") ?? "";
    let loadRanges;
    for (const token of ua.toLowerCase().split(/[\s();,]+/)) {
      const load = agents.get(token.split("/", 1)[0]);
      if (!load) continue;
      if (loadRanges && loadRanges !== load) return false;
      loadRanges = load;
    }
    if (loadRanges) return (await loadRanges())?.check(ip, type) ?? false;

    const ranges = await Promise.all(ipOnly.map(load => load()));
    return ranges.some(list => list?.check(ip, type));
  };
}
