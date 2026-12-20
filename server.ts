import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { handleCachePurge, type CachePurgeOptions } from './src/server/cachePurge';
import { compressResponse } from './src/server/compression';
import { createCrawlerLookup } from './src/server/crawlerLookup';
import { discoveryResponse, markdownResponse, prefersMarkdown, type GeoOptions } from './src/server/geoEndpoints';
import { createCountryLookup } from './src/server/geoIp';
import { serve } from 'srvx';
import {
  handleLocalProxy,
  isProxyRequestPath,
  isServerRuntimeProxyMode,
} from './src/server/localProxy';
import { applyRateLimit, rateLimitIp, type RateLimitOptions } from './src/server/rateLimit';
import type { EnvLike } from './src/server/redisClient';
import { proxySitemap } from './src/server/sitemap';
import { applySsrCache, type SsrCacheOptions } from './src/server/ssrCache';
import {
  CHALLENGE_VERIFY_PATH, handleTurnstileGate, isApiRequest, isPostDetailPath, rateProof,
  resolveGateConfig, type FetchLike, type TurnstileGateOptions,
} from './src/server/turnstileGate';

const CLIENT_DIR = path.resolve(process.cwd(), 'dist/client');
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const SERVER_ENTRY = path.resolve(process.cwd(), 'dist/server/server.js');
const ADS_TXT_BODY = 'google.com, pub-5574866530496701, DIRECT, f08c47fec0942fa0';

const MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function tryServeFile(request: Request, root: string, decodedPath: string): Response | null {
  const filePath = path.resolve(root, '.' + decodedPath);
  if (!filePath.startsWith(root) || !existsSync(filePath)) return null;

  const stat = statSync(filePath);
  if (!stat.isFile()) return null;

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = decodedPath.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=3600';

  const body = request.method === 'HEAD' ? null : readFileSync(filePath);
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(stat.size),
      'Cache-Control': cacheControl,
    },
  });
}

function tryServeStatic(request: Request, decodedPath: string): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (decodedPath === '/' || decodedPath.includes('..')) return null;
  return tryServeFile(request, CLIENT_DIR, decodedPath) ?? tryServeFile(request, PUBLIC_DIR, decodedPath);
}

export function serverConfig(env: Record<string, string | undefined>) {
  const proxyMode = isServerRuntimeProxyMode(env);
  return {
    proxyMode,
    port: Number(env.PORT || 3000),
    hostname: env.HOST || (proxyMode ? '127.0.0.1' : '0.0.0.0'),
  };
}

type SsrHandler = { fetch: (request: Request) => Promise<Response> };

export type HandleRequestOptions = {
  env?: EnvLike;
  cachePurge?: CachePurgeOptions;
  geo?: GeoOptions;
  turnstile?: TurnstileGateOptions;
  rateLimit?: RateLimitOptions;
  ssrCache?: SsrCacheOptions;
};

function withExtraHeaders(response: Response, extra: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  const reader = response.headers as Headers & { getSetCookie?: () => string[] };
  const cookies = typeof reader.getSetCookie === "function" ? reader.getSetCookie() : [];
  if (cookies.length > 0) {
    headers.delete("set-cookie");
    for (const cookie of cookies) headers.append("set-cookie", cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleRequest(
  request: Request,
  proxyMode: boolean,
  ssrHandler: SsrHandler,
  options: HandleRequestOptions = {},
) {
  const url = new URL(request.url);
  const response = await routeRequest(request, proxyMode, ssrHandler, options, url);
  // The SSR cache is shared across hosts. Apply host policy only to the outgoing response.
  if (url.hostname.replace(/\.$/, '') !== 'canary.velog.io') return response;
  const robots = response.headers.get('X-Robots-Tag');
  if (robots && /\bnoindex\b/i.test(robots)) return response;
  return withExtraHeaders(response, { 'X-Robots-Tag': robots ? robots + ', noindex' : 'noindex' });
}

async function routeRequest(
  request: Request, proxyMode: boolean, ssrHandler: SsrHandler,
  options: HandleRequestOptions, url: URL,
) {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch (error) {
    if (error instanceof URIError) return new Response('Bad Request', { status: 400 });
    throw error;
  }

  if (decodedPath === '/api/cache/purge') {
    return handleCachePurge(request, { ...options.cachePurge, env: options.env ?? process.env });
  }

  if (decodedPath === '/healthz') {
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const response = await dispatch(request, proxyMode, ssrHandler, options, url, decodedPath);
  return compressResponse(request, response);
}

function isPageView(request: Request, pathname: string): boolean {
  if (request.method !== 'GET' || isApiRequest(request, pathname) || pathname.startsWith('/sitemap/')) return false;
  const headers = request.headers;
  if (['purpose', 'sec-purpose', 'x-purpose'].some(name => /prefetch|prerender/i.test(headers.get(name) ?? ''))) return false;
  if (isPostDetailPath(pathname) && (pathname.split('/')[2].endsWith('.md') || prefersMarkdown(headers.get('accept')))) return false;
  const dest = headers.get('sec-fetch-dest');
  return headers.get('x-velog-pageview') === '1' || !dest || dest === 'document' || dest === 'iframe';
}

function clientIpResponse(request: Request, env: EnvLike) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD');
    return new Response(null, { status: 405, headers });
  }
  headers.set('Content-Type', 'application/json; charset=utf-8');
  const ip = rateLimitIp(request, env);
  return new Response(request.method === 'HEAD' ? null : JSON.stringify({ ip }), { headers });
}

async function dispatch(
  request: Request, proxyMode: boolean, ssrHandler: SsrHandler,
  options: HandleRequestOptions, url: URL, decodedPath: string,
) {
  const env = options.env ?? process.env;
  if (decodedPath === '/ads.txt') {
    return new Response(request.method === 'HEAD' ? null : ADS_TXT_BODY, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'Content-Length': String(Buffer.byteLength(ADS_TXT_BODY)),
      },
    });
  }

  const discovery = discoveryResponse(request.method, decodedPath);
  if (discovery) return discovery;

  if (decodedPath === '/api/ip') return clientIpResponse(request, env);

  const sitemap = decodedPath.startsWith('/sitemap/');
  const staticRes = sitemap ? null : tryServeStatic(request, decodedPath);
  if (staticRes) return staticRes;
  // A different task may already have this chunk during a rolling deployment.
  if (decodedPath.startsWith('/assets/')) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  if (isProxyRequestPath(url.pathname)) {
    if (!proxyMode) return new Response('Not Found', { status: 404 });
    return handleLocalProxy(request, { env });
  }

  // Turnstile runs before the SSR cache so a challenge can never be stored or replayed as post HTML.
  const gateOptions = { now: options.rateLimit?.now, ...options.turnstile, env };
  const verify = url.pathname === CHALLENGE_VERIFY_PATH;
  const pageView = isPageView(request, url.pathname);
  const challenged = verify ? null : await handleTurnstileGate(request, gateOptions);
  // Check bans even on verification and country challenges, without spending another request.
  const limit = await applyRateLimit(request, { ...options.rateLimit, env, lookupCountry: gateOptions.lookupCountry }, {
    proof: rateProof(request, gateOptions),
    enforce: resolveGateConfig(env).mode === 'enforce',
    inspect: verify || !!challenged || !pageView,
    api: isApiRequest(request, url.pathname),
  });
  if (verify) return (await handleTurnstileGate(request, gateOptions, limit.limited ? limit : undefined))!;
  if (challenged) return limit.limited && limit.blocked ? limit.response : challenged;
  if (limit.limited) {
    const blocked = await handleTurnstileGate(request, gateOptions, limit);
    if (blocked) return blocked;
  }
  const limitHeaders = limit.limited ? undefined : limit.headers;
  if (pageView && request.headers.get('x-velog-pageview') === '1') {
    return new Response(null, { status: 204, headers: { ...limitHeaders, 'Cache-Control': 'private, no-store' } });
  }
  if (sitemap) return proxySitemap(request, decodedPath.slice('/sitemap/'.length));

  const markdown = await markdownResponse(request, url.pathname, options.geo);
  const response = markdown ?? await applySsrCache(request, () => ssrHandler.fetch(request), { ...options.ssrCache, env });

  const cacheStatus = response.headers.get('X-Velog-Cache');
  if (!markdown && cacheStatus) response.headers.set('X-Velog-SSR-Cache', cacheStatus);

  // Add Vary after HTML cache processing, including on hits from older entries.
  if (!markdown && isPostDetailPath(url.pathname) && /^text\/html\b/i.test(response.headers.get('content-type') ?? '')) {
    const vary = response.headers.get('vary');
    if (!vary?.split(',').some(name => ['accept', '*'].includes(name.trim().toLowerCase()))) {
      return withExtraHeaders(response, { ...limitHeaders, Vary: vary ? vary + ', Accept' : 'Accept' });
    }
  }
  return limitHeaders ? withExtraHeaders(response, limitHeaders) : response;
}

export async function productionOptions(env: EnvLike, fetchRanges?: FetchLike): Promise<HandleRequestOptions> {
  const gate = resolveGateConfig(env);
  return {
    env,
    turnstile: {
      lookupCountry: gate.mode !== 'off' && !gate.countries.includes('*')
        ? await createCountryLookup(env) : undefined,
      isVerifiedCrawler: createCrawlerLookup(fetchRanges),
    },
  };
}

if (import.meta.main) {
  const { default: ssrHandler }: { default: SsrHandler } = await import(SERVER_ENTRY);
  const { port, hostname, proxyMode } = serverConfig(process.env);
  const options = await productionOptions(process.env);
  const server = serve({
    gracefulShutdown: false,
    port,
    hostname,
    fetch: (request) => {
      // GA can exceed Bun's default idle timeout on a cold report.
      if (new URL(request.url).pathname === '/api/stats') request.runtime?.bun?.server.timeout(request, 85);
      return handleRequest(request, proxyMode, ssrHandler, options);
    },
  });
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    setTimeout(() => process.exit(1), 25_000);
    try {
      await server.close();
      process.exit(0);
    } catch (error) {
      console.error('Server shutdown failed', error);
      process.exit(1);
    }
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  console.log(`[velog-web] TanStack Start SSR server listening on http://${hostname}:${port}`);
  if (proxyMode) console.log('[velog-web] local API proxy enabled');
}
