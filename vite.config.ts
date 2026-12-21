import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';
import { handleLocalProxy, isProxyRequestPath, isServerRuntimeProxyMode } from './src/server/localProxy';

function velogDevProxy(): Plugin {
  return {
    name: 'velog-local-proxy',
    // Forward allowed /proxy/* routes only when VELOG_LOCAL_PROXY=1.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0] ?? '';
        if (!isProxyRequestPath(pathname)) {
          next();
          return;
        }
        if (!isServerRuntimeProxyMode(process.env)) {
          res.writeHead(404).end();
          return;
        }
        void proxyNodeRequest(req, res).catch(() => {
          if (res.headersSent) res.destroy();
          else res.writeHead(502).end();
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
  const protocol = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
  const init: RequestInit & { duplex: 'half' } = {
    method,
    headers,
    duplex: 'half',
    body: hasBody ? Readable.toWeb(req) as unknown as ReadableStream<Uint8Array> : undefined,
  };
  const request = new Request(`${protocol}://${host}${req.url ?? '/'}`, init);
  const response = await handleLocalProxy(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length > 0) res.setHeader('set-cookie', cookies);
  if (!response.body) {
    res.end();
    return;
  }
  const stream = Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>);
  await pipeline(stream, res);
}

const resolvePackage = createRequire(import.meta.url).resolve;

export default defineConfig({
  // Use the DOM-free entries for Markdown dependencies shared with the preview worker.
  resolve: {
    alias: {
      'hast-util-from-html-isomorphic': resolvePackage('hast-util-from-html-isomorphic'),
      'decode-named-character-reference': resolvePackage('decode-named-character-reference'),
    },
  },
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
