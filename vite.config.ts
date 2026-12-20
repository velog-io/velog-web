import type { IncomingMessage, ServerResponse } from 'node:http';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';
import { handleLocalProxy, isProxyRequestPath, isServerRuntimeProxyMode } from './src/server/localProxy';

function velogDevProxy(): Plugin {
  return {
    name: 'velog-local-proxy',
    // Forwards /proxy/v2, /proxy/v3, and /proxy/cache when VELOG_LOCAL_PROXY=1.
    configureServer(server) {
      if (!isServerRuntimeProxyMode(process.env)) return;
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0] ?? '';
        if (!isProxyRequestPath(pathname)) {
          next();
          return;
        }
        void proxyNodeRequest(req, res).catch((error: unknown) => {
          next(error instanceof Error ? error : new Error(String(error)));
        });
      });
    },
  };
}

async function proxyNodeRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const host = req.headers.host || '127.0.0.1:3000';
  const method = req.method || 'GET';
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const chunks: Buffer[] = [];
  if (hasBody) {
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
  }
  const request = new Request(`http://${host}${req.url ?? '/'}`, {
    method,
    headers,
    body: hasBody ? Buffer.concat(chunks) : undefined,
  });
  const response = await handleLocalProxy(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length > 0) res.setHeader('set-cookie', cookies);
  if (response.status === 204 || response.status === 304 || method === 'HEAD') {
    res.end();
    return;
  }
  res.end(Buffer.from(await response.arrayBuffer()));
}

export default defineConfig({
  plugins: [
    tsconfigPaths(),
    tanstackStart(),
    viteReact(),
    velogDevProxy(),
  ],
  server: {
    port: 3000,
  },
});
