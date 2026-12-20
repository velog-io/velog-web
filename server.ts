import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { serve } from 'srvx';
import {
  handleLocalProxy,
  isProxyRequestPath,
  isServerRuntimeProxyMode,
} from './src/server/localProxy';

const CLIENT_DIR = path.resolve(process.cwd(), 'dist/client');
const SERVER_ENTRY = path.resolve(process.cwd(), 'dist/server/server.js');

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
  '.txt': 'text/plain; charset=utf-8',
};

function tryServeStatic(request: Request, decodedPath: string): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;

  if (decodedPath === '/' || decodedPath.includes('..')) return null;

  const filePath = path.resolve(CLIENT_DIR, '.' + decodedPath);
  if (!filePath.startsWith(CLIENT_DIR) || !existsSync(filePath)) return null;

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

export function serverConfig(env: Record<string, string | undefined>) {
  const proxyMode = isServerRuntimeProxyMode(env);
  return {
    proxyMode,
    port: Number(env.PORT || 3000),
    hostname: env.HOST || (proxyMode ? '127.0.0.1' : '0.0.0.0'),
  };
}

type SsrHandler = { fetch: (request: Request) => Promise<Response> };

export function handleRequest(request: Request, proxyMode: boolean, ssrHandler: SsrHandler) {
  const url = new URL(request.url);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch (error) {
    if (error instanceof URIError) return new Response('Bad Request', { status: 400 });
    throw error;
  }
  if (isProxyRequestPath(url.pathname)) {
    if (!proxyMode) return new Response('Not Found', { status: 404 });
    return handleLocalProxy(request);
  }
  const staticRes = tryServeStatic(request, decodedPath);
  if (staticRes) return staticRes;
  return ssrHandler.fetch(request);
}

if (import.meta.main) {
  const { default: ssrHandler }: { default: SsrHandler } = await import(SERVER_ENTRY);
  const { port, hostname, proxyMode } = serverConfig(process.env);
  serve({
    port,
    hostname,
    fetch: (request) => handleRequest(request, proxyMode, ssrHandler),
  });
  console.log(`[velog-web] TanStack Start SSR server listening on http://${hostname}:${port}`);
  if (proxyMode) console.log('[velog-web] local API proxy enabled');
}
