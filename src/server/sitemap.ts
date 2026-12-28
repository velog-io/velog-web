import type { FetchLike } from './turnstileGate';

const PUBLIC = 'https://velog.io/sitemap/';
const MODERATOR = 'https://cache.velcdn.com/sitemap/';
const R2 = 'https://ops-storage.velcdn.com/sitemap/';
const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const UPLOAD_GRACE_MS = 15 * 60 * 1000;
const REFRESH_SECONDS = 300;
const legacyFiles = new Set(['sitemap.xml', 'general.xml', 'posts-recent.xml', 'posts-past.xml']);

export function sitemapCacheControl(seconds = REFRESH_SECONDS) {
  return `public, max-age=${seconds}, s-maxage=${seconds}`;
}

function sitemapRoute(path: string, now: number) {
  if (legacyFiles.has(path) || /^posts\/[0-9]+\.xml$/.test(path)) return { base: MODERATOR, ttl: 3600 };
  if (path === 'posts-7days.xml') return { base: MODERATOR, ttl: REFRESH_SECONDS };
  if (/^posts-[1-9]\d{3}-[1-4]Q\.xml$/.test(path)) return { base: R2, ttl: REFRESH_SECONDS };

  const date = /^posts-([1-9]\d{3}-\d{2}-\d{2})\.xml$/.exec(path)?.[1];
  if (!date) return null;
  // Round-trip to reject dates that JS normalizes, such as February 30.
  const midnight = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return null;

  const age = now + KST_OFFSET_MS - midnight;
  if (age < 0) return null;
  if (age < DAY_MS) return { base: MODERATOR, ttl: REFRESH_SECONDS };
  // Only yesterday can still be uploading. Older gaps can be deliberate spam exclusions.
  return { base: R2, ttl: 86400, allowFallback: age < DAY_MS + UPLOAD_GRACE_MS };
}

export function createSitemapList(fetchImpl: FetchLike = fetch, now = Date.now) {
  let lastGood: string[] | undefined;
  let expiresAt = 0;
  let pending: Promise<string[]> | undefined;

  async function refresh() {
    const response = await fetchImpl('https://cache.velcdn.com/api/sitemaps', {
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error('Sitemap list unavailable');
    }
    const data = await response.json() as { sitemaps?: unknown };
    if (!Array.isArray(data?.sitemaps)) throw new Error('Invalid sitemap list');
    const time = now();
    const urls = data.sitemaps.filter((url): url is string =>
      typeof url === 'string' && url.startsWith(PUBLIC) && !!sitemapRoute(url.slice(PUBLIC.length), time));
    if (!urls.length) throw new Error('Empty sitemap list');
    lastGood = [...new Set(urls)];
    expiresAt = time + REFRESH_SECONDS * 1000;
    return lastGood;
  }

  return async () => {
    if (lastGood && now() < expiresAt) return lastGood;
    pending ??= refresh()
      .catch(() => lastGood ?? [PUBLIC + 'sitemap.xml'])
      .finally(() => { pending = undefined; });
    return pending;
  };
}

export async function proxySitemap(
  request: Request, path: string, fetchImpl: FetchLike = fetch, now = Date.now(),
) {
  const head = request.method === 'HEAD';
  const error = (status: number) => new Response(null, {
    status, headers: { 'Cache-Control': 'no-store', ...(status === 405 && { Allow: 'GET, HEAD' }) },
  });
  if (!head && request.method !== 'GET') return error(405);
  const route = sitemapRoute(path, now);
  if (!route) return error(404);

  const load = (base: string) => fetchImpl(base + path, {
    method: request.method,
    headers: { 'User-Agent': request.headers.get('user-agent') ?? '' },
    redirect: 'error',
    signal: request.signal,
  });
  try {
    let upstream = await load(route.base);
    const fallback = upstream.status === 404 && route.allowFallback;
    if (fallback) {
      void upstream.body?.cancel().catch(() => {});
      upstream = await load(MODERATOR);
    }
    if (head || upstream.status !== 200) void upstream.body?.cancel().catch(() => {});
    if (upstream.status !== 200) {
      return error(upstream.status === 404 || upstream.status >= 500 ? upstream.status : 502);
    }

    return new Response(head ? null : upstream.body, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        // Recheck R2 on the very next request after a temporary moderator response.
        'Cache-Control': fallback ? 'no-store' : sitemapCacheControl(route.ttl),
      },
    });
  } catch {
    return error(502);
  }
}
