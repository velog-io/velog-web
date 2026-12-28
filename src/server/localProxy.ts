import { appendSessionCookies, localSessionCookies } from '../lib/api/sessionCookies';
export { sanitizeSetCookie } from '../lib/api/sessionCookies';

export const DEFAULT_V3_TARGET = 'https://v3.velog.io';
export const DEFAULT_CACHE_TARGET = 'https://cache.velcdn.com';
export const DEFAULT_ANALYTICS_TARGET = 'https://analytics.velog.io';
export const PROXY_ORIGIN = 'https://velog.io';
export const PROXY_REFERER = 'https://velog.io/';
export const PROXY_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 velog-web-local-proxy/1.0';

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'accept-encoding',
]);

const PROXY_ROUTE = /^\/proxy\/(v3|cache|analytics)(?=\/|$)/;

const CACHE_PATHS = new Set([
  '/proxy/cache/api/trending-posts',
  '/proxy/cache/api/categories',
  '/proxy/cache/api/curated-posts',
  '/proxy/cache/api/posts',
  '/proxy/cache/api/tag-posts',
  '/proxy/cache/api/sponsored-feeds',
]);

export type ProxyVersion = 'v3' | 'cache' | 'analytics';

export type ProxyTargetConfig = Record<ProxyVersion, string>;

export type EnvLike = Record<string, string | undefined | null>;

export type ProxyFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type HandleProxyOptions = {
  targets?: ProxyTargetConfig;
  env?: EnvLike;
  fetchImpl?: ProxyFetch;
};

export function isProxyRequestPath(pathname: string): boolean {
  return pathname === '/proxy' || pathname.startsWith('/proxy/');
}

export function isServerRuntimeProxyMode(env: EnvLike): boolean {
  return env.VELOG_LOCAL_PROXY === '1';
}

export function proxyTargetsFromEnv(env: EnvLike): ProxyTargetConfig {
  return {
    v3: stripTrailingSlash(env.VELOG_PROXY_V3_TARGET || DEFAULT_V3_TARGET),
    cache: stripTrailingSlash(env.VELOG_PROXY_CACHE_TARGET || DEFAULT_CACHE_TARGET),
    analytics: stripTrailingSlash(env.VELOG_PROXY_ANALYTICS_TARGET || DEFAULT_ANALYTICS_TARGET),
  };
}

export function rewriteProxyUrl(requestUrl: URL, targets: ProxyTargetConfig): URL | null {
  const match = PROXY_ROUTE.exec(requestUrl.pathname);
  if (!match) return null;
  const version = match[1] as ProxyVersion;
  const suffix = requestUrl.pathname.slice(match[0].length);
  const path = suffix || '/';
  const base = stripTrailingSlash(targets[version]);
  return new URL(`${base}${path}${requestUrl.search}`);
}

export function buildUpstreamRequestHeaders(incoming: Headers, cache = false): Headers {
  const headers = new Headers();
  const blocked = hopByHopNames(incoming);
  incoming.forEach((value, key) => {
    const name = key.toLowerCase();
    if (cache && (name === 'cookie' || name === 'authorization')) return;
    if (blocked.has(name) || name === 'origin' || name === 'referer' || name === 'user-agent') return;
    if (name === 'cookie') {
      const cookies = localSessionCookies(value);
      if (cookies) headers.set('cookie', cookies);
      return;
    }
    headers.append(key, value);
  });
  headers.set('Origin', PROXY_ORIGIN);
  headers.set('Referer', PROXY_REFERER);
  headers.set('User-Agent', PROXY_USER_AGENT);
  return headers;
}

export function buildProxyResponseHeaders(upstream: Headers, request: Request, env = readRuntimeEnv()): Headers {
  const headers = new Headers();
  const blocked = hopByHopNames(upstream);
  blocked.add('content-encoding');
  upstream.forEach((value, key) => {
    const name = key.toLowerCase();
    if (blocked.has(name) || name.startsWith('access-control-') || name === 'set-cookie') return;
    headers.append(key, value);
  });
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/proxy/cache')) {
    appendSessionCookies(upstream, headers, !isHttps(request));
  }
  applyCors(headers, allowedOrigin(request, env));
  return headers;
}

function isHttps(request: Request) {
  return new URL(request.url).protocol === 'https:' ||
    request.headers.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase() === 'https';
}

function allowedOrigin(request: Request, env: EnvLike) {
  const origin = request.headers.get('origin');
  if (!origin || origin === 'null') return null;
  const allowed = env.VELOG_LOCAL_PROXY_ALLOWED_ORIGINS?.split(',').map(value => value.trim());
  const local = new URL(request.url);
  if (isHttps(request)) local.protocol = 'https:';
  return origin === local.origin || allowed?.includes(origin) ? origin : null;
}

// Only expose the routes used by the web app, with their upstream methods.
const apiRoutes: Array<[RegExp, string[]]> = [
  [/^\/graphql$/, ['GET', 'HEAD', 'POST']],
  [/^\/api\/files\/v3\/upload$/, ['POST']],
  [/^\/api\/auth\/v3\/(sendmail|register\/local|social\/register|logout)$/, ['POST']],
  [/^\/api\/auth\/v3\/(code\/[^/]+|social\/profile|social\/redirect\/(github|google|facebook))$/, ['GET']],
  [/^\/api\/comments\/v3$/, ['POST']],
  [/^\/api\/notifications\/v3$/, ['GET', 'DELETE']],
  [/^\/api\/notifications\/v3\/not-noticed-count$/, ['GET']],
  [/^\/api\/notifications\/v3\/(noticed|read|read-all)$/, ['POST']],
  [/^\/api\/series\/v3$/, ['GET', 'POST']],
  [/^\/api\/(comments|series)\/v3\/[^/]+$/, ['PATCH', 'DELETE']],
  [/^\/api\/comments\/v3\/[^/]+\/replies$/, ['GET']],
  [/^\/api\/posts\/v3\/search$/, ['GET']],
  [/^\/api\/posts\/v3\/[^/]+$/, ['DELETE']],
  [/^\/api\/posts\/v3\/[^/]+\/history$/, ['POST']],
  [/^\/api\/posts\/v3\/[^/]+\/history\/latest$/, ['GET']],
];

function proxyMethods(path: string) {
  if (CACHE_PATHS.has(path)) return ['GET', 'HEAD'];
  if (path === '/proxy/analytics/v1/views') return ['POST'];
  if (!path.startsWith('/proxy/v3/')) return;
  const route = path.slice('/proxy/v3'.length);
  return apiRoutes.find(([pattern]) => pattern.test(route))?.[1];
}

const allowedHeaders = ['content-type', 'authorization', 'accept'];
async function readBody(request: Request, maxBytes: number) {
  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

export async function handleLocalProxy(request: Request, options: HandleProxyOptions = {}): Promise<Response> {
  const env = options.env ?? readRuntimeEnv();
  if (!isServerRuntimeProxyMode(env)) return jsonError(404, 'Not Found');
  const url = new URL(request.url);
  const origin = allowedOrigin(request, env);
  if (request.headers.has('origin') && !origin) return jsonError(403, 'Forbidden');
  const upstreamUrl = rewriteProxyUrl(url, options.targets ?? proxyTargetsFromEnv(env));
  const cache = url.pathname.startsWith('/proxy/cache/');
  const upload = url.pathname === '/proxy/v3/api/files/v3/upload';
  const view = url.pathname === '/proxy/analytics/v1/views';
  const methods = proxyMethods(url.pathname);
  if (!upstreamUrl || !methods) return jsonError(404, 'Not Found', origin);

  if (request.method === 'OPTIONS') {
    const method = request.headers.get('access-control-request-method') ?? '';
    const requested = request.headers.get('access-control-request-headers');
    if (!origin || !methods.includes(method) ||
        requested?.split(',').some(name => !allowedHeaders.includes(name.trim().toLowerCase()))) {
      return jsonError(403, 'Forbidden');
    }
    const headers = new Headers({
      'Access-Control-Allow-Methods': methods.join(', '),
      'Access-Control-Allow-Headers': allowedHeaders.join(', '),
    });
    applyCors(headers, origin);
    return new Response(null, { status: 204, headers });
  }
  if (!methods.includes(request.method)) return jsonError(405, 'Method Not Allowed', origin);
  // Allow a 15 MiB editor image plus multipart headers and fields.
  const maxBytes = view ? 16 * 1024 : (upload ? 16 : 10) * 1024 * 1024;
  if (Number(request.headers.get('content-length')) > maxBytes) return jsonError(413, 'Payload Too Large', origin);
  const payload = await readBody(request, maxBytes).catch(() => false as const);
  if (payload === false) return jsonError(400, 'Bad Request', origin);
  if (payload === null) return jsonError(413, 'Payload Too Large', origin);
  const timeout = AbortSignal.timeout(30000);
  const fetchImpl = options.fetchImpl ?? fetch;
  let upstream: Response;
  try {
    upstream = await fetchImpl(upstreamUrl, {
      method: request.method,
      headers: buildUpstreamRequestHeaders(request.headers, cache),
      body: payload,
      signal: AbortSignal.any([timeout, request.signal]),
      redirect: 'manual',
    });
  } catch {
    return timeout.aborted ? jsonError(504, 'Gateway Timeout', origin) : jsonError(502, 'Bad Gateway', origin);
  }
  if (upstream.status >= 400) {
    console.error(`[velog-web] proxy ${request.method} ${PROXY_ROUTE.exec(url.pathname)?.[1]} -> ${upstream.status}`);
  }
  const headers = buildProxyResponseHeaders(upstream.headers, request, env);
  const body = responseBody(request, upstream);
  return new Response(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

function readRuntimeEnv(): EnvLike {
  const proc = (globalThis as { process?: { env?: EnvLike } }).process;
  return proc?.env ?? {};
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function hopByHopNames(headers: Headers): Set<string> {
  const names = new Set(HOP_BY_HOP);
  const connection = headers.get('connection');
  if (!connection) return names;
  for (const part of connection.split(',')) {
    const name = part.trim().toLowerCase();
    if (name) names.add(name);
  }
  return names;
}

function applyCors(headers: Headers, origin: string | null): void {
  if (!origin) return;
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Credentials', 'true');
  const vary = headers.get('vary');
  if (!vary) {
    headers.set('Vary', 'Origin');
    return;
  }
  const hasOrigin = vary
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .includes('origin');
  if (!hasOrigin) headers.set('Vary', `${vary}, Origin`);
}

function responseBody(request: Request, upstream: Response): BodyInit | null {
  const status = upstream.status;
  if (request.method.toUpperCase() === 'HEAD' || status === 204 || status === 205 || status === 304) {
    return null;
  }
  return upstream.body;
}

function jsonError(status: number, error: string, origin: string | null = null): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  applyCors(headers, origin);
  return Response.json({ error }, { status, headers });
}
