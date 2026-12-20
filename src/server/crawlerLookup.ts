import type { FetchLike } from "./turnstileGate";
import { BlockList, isIP } from "node:net";

const SOURCES = ["googlebot", "user-triggered-fetchers-google"];

async function fetchRanges(fetchImpl: FetchLike): Promise<BlockList> {
  const ranges = new BlockList();
  await Promise.all(SOURCES.map(async (name) => {
    const url = `https://developers.google.com/search/apis/ipranges/${name}.json`;
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw new Error("Crawler ranges unavailable");
    const { prefixes } = await response.json() as {
      prefixes: Array<{ ipv4Prefix?: string; ipv6Prefix?: string }>;
    };
    for (const prefix of prefixes) {
      const [address, bits] = (prefix.ipv4Prefix ?? prefix.ipv6Prefix ?? "").split("/");
      const family = isIP(address);
      if (!family || !Number.isInteger(Number(bits)) || Number(bits) <= 0) throw new Error("Invalid prefix");
      ranges.addSubnet(address, Number(bits), family === 6 ? "ipv6" : "ipv4");
    }
  }));
  return ranges;
}

export function createCrawlerLookup(fetchImpl: FetchLike = fetch) {
  let cached: Promise<BlockList | null> | undefined;
  let expires = 0;
  return async (_request: Request, ip: string) => {
    const family = isIP(ip);
    if (!family) return false;
    if (!cached || Date.now() >= expires) {
      expires = Date.now() + 3_600_000;
      cached = fetchRanges(fetchImpl).catch(() => {
        expires = Date.now() + 60_000;
        return null;
      });
    }
    return (await cached)?.check(ip, family === 6 ? "ipv6" : "ipv4") ?? false;
  };
}
