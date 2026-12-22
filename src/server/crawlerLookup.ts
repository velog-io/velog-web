import { TOML } from "bun";
import { BlockList, isIP } from "node:net";
import type { FetchLike } from "./turnstileGate";

const PUBLIC_RANGES = ["public", "other"];
const AGENT_JSON_FEEDS = {
  "alpha": "https://example.org/alpha.json",
  "bravo": "https://example.org/bravo.json",
  "charlie": "https://example.org/charlie.json",
  "delta": "https://example.org/delta.json",
  "echo": "https://example.org/echo.json",
};
const SERVICE_TOKENS = ["two", "three", "four", "one"];
const SAIL = "https://example.org/services";
const REFRESH_MS = 120_000;
const RETRY_MS = 15_000;
const MAX_AGE_MS = 10 * REFRESH_MS;

function addPrefix(ranges: BlockList, prefix: string, family: 4 | 6, allowHost = false) {
  const width = family === 6 ? 128 : 32;
  const [address, bits = allowHost ? String(width) : "", extra] = prefix.split("/");
  if (isIP(address) !== family || extra !== undefined || !/^[1-9]\d*$/.test(bits) || Number(bits) > width) {
    throw new Error("Invalid crawler prefix");
  }
  ranges.addSubnet(address, Number(bits), family === 6 ? "ipv6" : "ipv4");
}

async function jsonRanges(response: Response) {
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
  return { ranges, maxAge: MAX_AGE_MS };
}

async function ServiceRanges(response: Response) {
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
    if (!SERVICE_TOKENS.includes(agent)) continue;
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
  if (!ranges.size) throw new Error("Missing Service services");
  return { ranges, maxAge: Math.min(expires_after * 1000, MAX_AGE_MS) };
}

// Cache each feed independently and share an in-flight refresh between requests.
function rangeCache<T>(
  url: string, parse: (response: Response) => Promise<{ ranges: T; maxAge: number }>,
  fetchImpl: FetchLike, now: () => number,
) {
  let ranges: T | undefined;
  let validUntil = 0;
  let retryAt = 0;
  let pending: Promise<void> | undefined;

  async function refresh() {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
      if (!response.ok) throw new Error("Crawler ranges unavailable");
      const next = await parse(response);
      ranges = next.ranges;
      validUntil = now() + next.maxAge;
      retryAt = Math.min(validUntil, now() + REFRESH_MS);
    } catch {
      retryAt = now() + RETRY_MS;
      console.warn(`[velog-web] Crawler range refresh failed: ${url}`);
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

export function createCrawlerLookup(fetchImpl: FetchLike = fetch, now = Date.now) {
  const Sample = PUBLIC_RANGES.map(name =>
    rangeCache(`https://example.org/${name}.json`, jsonRanges, fetchImpl, now));
  const agents = new Map<string, () => Promise<BlockList | undefined>>();
  for (const [agent, url] of Object.entries(AGENT_JSON_FEEDS)) {
    agents.set(agent, rangeCache(url, jsonRanges, fetchImpl, now));
  }
  const Service = rangeCache(SAIL, ServiceRanges, fetchImpl, now);
  for (const agent of SERVICE_TOKENS) agents.set(agent, async () => (await Service())?.get(agent));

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

        const ranges = await Promise.all(Sample.map(load => load()));
    return ranges.some(list => list?.check(ip, type));
  };
}
