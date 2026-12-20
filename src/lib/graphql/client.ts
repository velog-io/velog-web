import { createServerOnlyFn } from '@tanstack/react-start';
import { appendSessionCookies } from '../api/sessionCookies';

// TanStack Start merges Set-Cookie per request, including expiration updates.
export const forwardSessionCookies = createServerOnlyFn(async (headers: Headers) => {
  const cookies = new Headers();
  appendSessionCookies(headers, cookies);
  if (!cookies.has('set-cookie')) return;
  const { appendResponseHeader } = await import('@tanstack/react-start/server');
  appendResponseHeader('Set-Cookie', cookies.getSetCookie());
});

export type GraphqlEndpoint = 'v2' | 'v3';
export type ApiEndpoint = GraphqlEndpoint | 'cache';

type GraphqlFetchOptions = {
  endpoint?: GraphqlEndpoint;
  query: string;
  variables?: Record<string, unknown>;
  cookieHeader?: string;
  signal?: AbortSignal;
};

const DEFAULT_HOSTS: Record<ApiEndpoint, string> = {
  v2: 'https://v2.velog.io',
  v3: 'https://v3.velog.io',
  cache: 'https://cache.velcdn.com',
};

const LOCAL_PROXY_DEFAULT_PORT = '3100';

type EnvMap = Record<string, string | undefined | null>;

export type ApiHostContext = {
  endpoint: ApiEndpoint;
  env?: EnvMap;
  viteEnv?: EnvMap;
  browser?: {
    hostname?: string;
    origin?: string;
    proxyFlag?: unknown;
  } | null;
};

function readRuntimeEnv(): EnvMap {
  const proc = (globalThis as { process?: { env?: EnvMap } }).process;
  return proc?.env ?? {};
}

function readViteEnvRecord(): EnvMap {
  const env = import.meta.env as Record<string, string | boolean | undefined> | undefined;
  if (!env) return {};
  const out: EnvMap = {};
  for (const key of ['VITE_API_V2_HOST', 'VITE_API_V3_HOST', 'VITE_API_CACHE_HOST', 'VITE_VELOG_LOCAL_PROXY']) {
    const value = env[key];
    if (typeof value === 'string' && value) out[key] = value;
  }
  return out;
}

function nonEmpty(value: string | undefined | null): string | undefined {
  return value ? value : undefined;
}

export function isLocalHostname(hostname: string | undefined | null): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function isProxyFlag(value: unknown): boolean {
  return value === 1 || value === true || value === '1' || value === 'true';
}

function proxyModeEnabled(ctx: ApiHostContext): boolean {
  if (ctx.browser) {
    if (!isLocalHostname(ctx.browser.hostname)) return false;
    return isProxyFlag(ctx.browser.proxyFlag) || isProxyFlag(ctx.viteEnv?.VITE_VELOG_LOCAL_PROXY);
  }
  return ctx.env?.VELOG_LOCAL_PROXY === '1';
}

function explicitApiHost(ctx: ApiHostContext): string | undefined {
  const env = ctx.env ?? {};
  const viteEnv = ctx.viteEnv ?? {};
  if (ctx.endpoint === 'v2') return nonEmpty(env.API_V2_HOST) || nonEmpty(viteEnv.VITE_API_V2_HOST);
  if (ctx.endpoint === 'v3') return nonEmpty(env.API_V3_HOST) || nonEmpty(viteEnv.VITE_API_V3_HOST);
  return nonEmpty(env.API_CACHE_HOST) || nonEmpty(viteEnv.VITE_API_CACHE_HOST);
}

export function resolveApiHost(ctx: ApiHostContext): string {
  const explicit = explicitApiHost(ctx);
  if (explicit) return explicit.replace(/\/$/, '');
  if (proxyModeEnabled(ctx)) return localProxyBase(ctx).replace(/\/$/, '');
  return DEFAULT_HOSTS[ctx.endpoint];
}

function localProxyBase(ctx: ApiHostContext): string {
  const version = ctx.endpoint;
  if (ctx.browser) {
    const origin = ctx.browser.origin?.replace(/\/$/, '') ?? '';
    return origin ? `${origin}/proxy/${version}` : `/proxy/${version}`;
  }
  const port = nonEmpty(ctx.env?.PORT) || LOCAL_PROXY_DEFAULT_PORT;
  return `http://127.0.0.1:${port}/proxy/${version}`;
}

function currentHostContext(endpoint: ApiEndpoint): ApiHostContext {
  const env = readRuntimeEnv();
  const viteEnv = readViteEnvRecord();
  if (typeof window !== 'undefined') {
    return {
      endpoint,
      env,
      viteEnv,
      browser: {
        hostname: window.location?.hostname,
        origin: window.location?.origin,
        proxyFlag: window.__VELOG_LOCAL_PROXY__,
      },
    };
  }
  return { endpoint, env, viteEnv, browser: null };
}

export function getApiV2Host(): string {
  return resolveApiHost(currentHostContext('v2'));
}

export function getApiV3Host(): string {
  return resolveApiHost(currentHostContext('v3'));
}

export function getApiCacheHost(): string {
  return resolveApiHost(currentHostContext('cache'));
}

export function isLocalProxyActive(): boolean {
  return proxyModeEnabled(currentHostContext('v2'));
}

export function proxyBootstrapValue(): 0 | 1 {
  if (typeof window !== 'undefined') {
    return window.__VELOG_LOCAL_PROXY__ === 1 ? 1 : 0;
  }
  const env = readRuntimeEnv();
  return env.VELOG_LOCAL_PROXY === '1' ? 1 : 0;
}

function getHost(endpoint: GraphqlEndpoint): string {
  return endpoint === 'v3' ? getApiV3Host() : getApiV2Host();
}

declare global {
  interface Window {
    __VELOG_LOCAL_PROXY__?: number;
  }
}

export class GraphqlError extends Error {
  constructor(
    message: string,
    readonly errors?: unknown,
  ) {
    super(message);
    this.name = 'GraphqlError';
  }
}

export async function graphqlFetch<T>({
  endpoint = 'v2',
  query,
  variables,
  cookieHeader,
  signal,
}: GraphqlFetchOptions): Promise<T> {
  const host = getHost(endpoint).replace(/\/$/, '');
  const url = `${host}/graphql`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }

  const isClient = typeof window !== 'undefined';
  const timeout = AbortSignal.timeout(30_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  const response = await fetch(url, {
    method: 'POST',
    signal: requestSignal,
    headers,
    body: JSON.stringify({ query, variables }),
    credentials: isClient ? 'include' : 'omit',
    cache: 'no-store',
  });

  if (!isClient && cookieHeader) await forwardSessionCookies(response.headers);

  const json = (await response.json().catch(() => {
    requestSignal.throwIfAborted();
    return null;
  })) as {
    data?: T;
    errors?: Array<{ message?: string }>;
  } | null;

  if (!response.ok) {
    throw new GraphqlError(
      json?.errors?.[0]?.message ?? `GraphQL request failed with ${response.status}`,
      json?.errors,
    );
  }

  if (json?.errors?.length) {
    throw new GraphqlError(json.errors[0]?.message ?? 'GraphQL error', json.errors);
  }

  if (!json?.data) {
    throw new GraphqlError('GraphQL response did not include data');
  }

  return json.data;
}
