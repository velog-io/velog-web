import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { serve } from 'srvx';
import {
  handleLocalProxy,
  isProxyRequestPath,
  isServerRuntimeProxyMode,
  proxyTargetsFromEnv,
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

const serverModule: { default: { fetch: (request: Request) => Promise<Response> } } = await import(
  SERVER_ENTRY
);
const ssrHandler = serverModule.default;

function tryServeStatic(request: Request): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;

  const url = new URL(request.url);
  const decodedPath = decodeURIComponent(url.pathname);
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

const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOST || '0.0.0.0';
const proxyMode = isServerRuntimeProxyMode(process.env);

serve({
  port,
  hostname,
  fetch(request) {
    const url = new URL(request.url);
    if (isProxyRequestPath(url.pathname)) {
      return handleLocalProxy(request);
    }
    const staticRes = tryServeStatic(request);
    if (staticRes) return staticRes;
    return ssrHandler.fetch(request);
  },
});

console.log(`[velog-web] TanStack Start SSR server listening on http://${hostname}:${port}`);
if (proxyMode) {
  const targets = proxyTargetsFromEnv(process.env);
  console.log(
    `[velog-web] local API proxy /proxy/v2 -> ${targets.v2} , /proxy/v3 -> ${targets.v3} , /proxy/cache -> ${targets.cache}`,
  );
}
