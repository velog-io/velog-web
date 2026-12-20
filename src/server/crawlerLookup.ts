import type { FetchLike } from "./turnstileGate";
import { BlockList, isIP } from "node:net";

const SOURCES = ["public", "other"];
const REFRESH_MS = 120_000;
const RETRY_MS = 15_000;
const MAX_AGE_MS = 10 * REFRESH_MS;

async function fetchRanges(name: string, fetchImpl: FetchLike): Promise<BlockList> {
  const url = `https://example.org/${name}.json`;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error("Crawler ranges unavailable");
  const { prefixes } = await response.json() as {
    prefixes: Array<{ ipv4Prefix?: string; ipv6Prefix?: string }>;
  };
  if (!Array.isArray(prefixes) || !prefixes.length) throw new Error("Empty crawler ranges");
  const ranges = new BlockList();
  for (const prefix of prefixes) {
    const [address, bits, extra] = (prefix.ipv4Prefix ?? prefix.ipv6Prefix ?? "").split("/");
    const family = isIP(address);
    if (!family || extra !== undefined || !/^[1-9]\d*$/.test(bits) || Number(bits) > (family === 6 ? 128 : 32)) {
      throw new Error("Invalid prefix");
    }
    ranges.addSubnet(address, Number(bits), family === 6 ? "ipv6" : "ipv4");
  }
  return ranges;
}

// A failure in one Sample feed must not invalidate the other feed.
function rangeCache(name: string, fetchImpl: FetchLike, now: () => number) {
  let ranges: BlockList | undefined;
  let validUntil = 0;
  let retryAt = 0;
  let pending: Promise<void> | undefined;

  return async () => {
    if (now() >= retryAt) {
      pending ??= fetchRanges(name, fetchImpl)
        .then((next) => {
          ranges = next;
          validUntil = now() + MAX_AGE_MS;
          retryAt = now() + REFRESH_MS;
        })
        .catch(() => {
          retryAt = now() + RETRY_MS;
          console.warn(`[velog-web] Sample crawler range refresh failed: ${name}`);
        })
        .finally(() => { pending = undefined; });
      await pending;
    }
    return now() < validUntil ? ranges : undefined;
  };
}

export function createCrawlerLookup(fetchImpl: FetchLike = fetch, now = Date.now) {
  const sources = SOURCES.map(name => rangeCache(name, fetchImpl, now));
  return async (_request: Request, ip: string) => {
    const family = isIP(ip);
    if (!family) return false;
    const ranges = await Promise.all(sources.map(load => load()));
    return ranges.some(list => list?.check(ip, family === 6 ? "ipv6" : "ipv4"));
  };
}
