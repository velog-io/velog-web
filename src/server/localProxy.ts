export const DEFAULT_V2_TARGET = 'https://v2.velog.io';
export const DEFAULT_V3_TARGET = 'https://v3.velog.io';
export const DEFAULT_CACHE_TARGET = 'https://cache.velcdn.com';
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

const STRIP_RESPONSE = new Set([
  ...HOP_BY_HOP,
  'content-encoding',
  'access-control-allow-origin',
  'access-control-allow-credentials',
  'access-control-allow-headers',
  'access-control-allow-methods',
  'access-control-expose-headers',
  'access-control-max-age',
]);

const PROXY_ROUTE = /^\/proxy\/(v2|v3|cache)(?=\/|$)/;

export type ProxyVersion = 'v2' | 'v3' | 'cache';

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

export function isTruthyProxyFlag(value: unknown): boolean {
  return value === 1 || value === true || value === '1' || value === 'true';
}

export function isServerRuntimeProxyMode(env: EnvLike): boolean {
  return isTruthyProxyFlag(env.VELOG_LOCAL_PROXY) || isTruthyProxyFlag(env.VITE_VELOG_LOCAL_PROXY);
}

export function proxyTargetsFromEnv(env: EnvLike): ProxyTargetConfig {
  return {
    v2: stripTrailingSlash(env.VELOG_PROXY_V2_TARGET || DEFAULT_V2_TARGET),
    v3: stripTrailingSlash(env.VELOG_PROXY_V3_TARGET || DEFAULT_V3_TARGET),
    cache: stripTrailingSlash(env.VELOG_PROXY_CACHE_TARGET || DEFAULT_CACHE_TARGET),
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

export function sanitizeSetCookie(cookie: string): string {
  const parts = cookie.split(';');
  const kept: string[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const trimmed = (parts[index] ?? '').trim();
    if (!trimmed) continue;
    if (index === 0) {
      kept.push(trimmed);
      continue;
    }
    const eq = trimmed.indexOf('=');
    const key = (eq === -1 ? trimmed : trimmed.slice(0, eq)).trim().toLowerCase();
    const value = eq === -1 ? '' : trimmed.slice(eq + 1).trim();
    if (key === 'domain' || key === 'secure') continue;
    if (key === 'samesite') {
      const normalized = value.replace(/^"|"$/g, '');
      // SameSite=None is ignored by browsers unless Secure is set, and Secure
      // cookies are not stored on http://localhost.
      kept.push(normalized.toLowerCase() === 'none' || normalized === '' ? 'SameSite=Lax' : trimmed);
      continue;
    }
    kept.push(trimmed);
  }
  return kept.join('; ');
}

export function buildUpstreamRequestHeaders(incoming: Headers): Headers {
  const headers = new Headers();
  const blocked = hopByHopNames(incoming);
  incoming.forEach((value, key) => {
    const name = key.toLowerCase();
    if (blocked.has(name) || name === 'origin' || name === 'referer' || name === 'user-agent') return;
    headers.append(key, value);
  });
  headers.set('Origin', PROXY_ORIGIN);
  headers.set('Referer', PROXY_REFERER);
  headers.set('User-Agent', PROXY_USER_AGENT);
  return headers;
}

export function buildProxyResponseHeaders(upstream: Headers, requestOrigin: string | null): Headers {
  const headers = new Headers();
  const blocked = new Set([...STRIP_RESPONSE, ...hopByHopNames(upstream)]);
  upstream.forEach((value, key) => {
    const name = key.toLowerCase();
    if (blocked.has(name) || name === 'set-cookie') return;
    headers.append(key, value);
  });
  for (const cookie of readSetCookies(upstream)) {
    headers.append('set-cookie', sanitizeSetCookie(cookie));
  }
  applyCors(headers, requestOrigin);
  return headers;
}

export function buildPreflightHeaders(request: Request): Headers {
  const headers = new Headers();
  applyCors(headers, request.headers.get('origin'));
  const requested = request.headers.get('access-control-request-headers');
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set(
    'Access-Control-Allow-Headers',
    requested && requested.trim() ? requested : 'Content-Type, Authorization, Accept, Cookie',
  );
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

export async function handleLocalProxy(request: Request, options: HandleProxyOptions = {}): Promise<Response> {
  const url = new URL(request.url);
  if (!isProxyRequestPath(url.pathname)) {
    return jsonError(404, 'Not Found', request);
  }

  const targets = options.targets ?? proxyTargetsFromEnv(options.env ?? readRuntimeEnv());
  const upstreamUrl = rewriteProxyUrl(url, targets);
  if (!upstreamUrl) {
    return jsonError(404, 'Not Found', request);
  }

  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildPreflightHeaders(request) });
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let upstream: Response;
  try {
    upstream = await fetchImpl(upstreamUrl, {
      method: request.method,
      headers: buildUpstreamRequestHeaders(request.headers),
      body: requestMayHaveBody(request.method) ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upstream fetch failed';
    return jsonError(502, 'Bad Gateway', request, { message });
  }

  await logUpstreamProblem(request, url, upstream);
  const headers = buildProxyResponseHeaders(upstream.headers, request.headers.get('origin'));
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

function readSetCookies(headers: Headers): string[] {
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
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

function requestMayHaveBody(method: string): boolean {
  const upper = method.toUpperCase();
  return upper !== 'GET' && upper !== 'HEAD';
}

function responseBody(request: Request, upstream: Response): BodyInit | null {
  const status = upstream.status;
  if (request.method.toUpperCase() === 'HEAD' || status === 204 || status === 205 || status === 304) {
    return null;
  }
  return upstream.body;
}

function jsonError(
  status: number,
  error: string,
  request: Request,
  extra?: Record<string, unknown>,
): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  applyCors(headers, request.headers.get('origin'));
  return new Response(JSON.stringify({ error, ...extra }), { status, headers });
}

async function logUpstreamProblem(request: Request, url: URL, upstream: Response): Promise<void> {
  const contentType = upstream.headers.get('content-type') ?? '';
  const shouldPeek = upstream.status >= 400 || contentType.includes('json');
  if (!shouldPeek) return;
  try {
    const preview = (await upstream.clone().text()).slice(0, 500);
    if (upstream.status >= 400 || /"errors"\s*:/.test(preview)) {
      console.error(
        `[velog-web] proxy ${request.method} ${url.pathname} -> ${upstream.status} ${preview}`,
      );
    }
  } catch {
    if (upstream.status >= 400) {
      console.error(`[velog-web] proxy ${request.method} ${url.pathname} -> ${upstream.status}`);
    }
  }
}
