import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_CACHE_TARGET,
  DEFAULT_V3_TARGET,
  PROXY_ORIGIN,
  PROXY_REFERER,
  PROXY_USER_AGENT,
  buildProxyResponseHeaders,
  buildUpstreamRequestHeaders,
  handleLocalProxy as proxy,
  proxyTargetsFromEnv,
  rewriteProxyUrl,
  sanitizeSetCookie as sanitize,
} from './localProxy';

const sanitizeSetCookie = (cookie: string) => sanitize(cookie, true);
function handleLocalProxy(request: Request, options: Parameters<typeof proxy>[1] = {}) {
  return proxy(request, { ...options, env: { VELOG_LOCAL_PROXY: '1', ...options.env } });
}

const targets = proxyTargetsFromEnv({});

describe('rewriteProxyUrl', () => {
  test('maps /proxy/v3 onto the upstream origin', () => {
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v3/graphql'), targets)?.href).toBe(
      'https://v3.velog.io/graphql',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v3'), targets)?.href).toBe(
      'https://v3.velog.io/',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v3/'), targets)?.href).toBe(
      'https://v3.velog.io/',
    );
    expect(
      rewriteProxyUrl(new URL('http://localhost:3100/proxy/v3/graphql?x=1&y=two'), targets)?.href,
    ).toBe('https://v3.velog.io/graphql?x=1&y=two');
    expect(
      rewriteProxyUrl(
        new URL('http://localhost:3100/proxy/v3/api/auth/v3/code/a%20b?next=%2Fhome'),
        targets,
      )?.href,
    ).toBe('https://v3.velog.io/api/auth/v3/code/a%20b?next=%2Fhome');
  });

  test('maps /proxy/cache onto cache.velcdn.com and keeps the query string', () => {
    expect(
      rewriteProxyUrl(
        new URL('http://localhost:3100/proxy/cache/api/trending-posts?timeframe=week&limit=3&offset=0'),
        targets,
      )?.href,
    ).toBe('https://cache.velcdn.com/api/trending-posts?timeframe=week&limit=3&offset=0');
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/cache'), targets)?.href).toBe(
      'https://cache.velcdn.com/',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/cache/'), targets)?.href).toBe(
      'https://cache.velcdn.com/',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/cache/api/check'), targets)?.href).toBe(
      'https://cache.velcdn.com/api/check',
    );
  });

  test('uses overridable targets and rejects unknown proxy paths', () => {
    const custom = proxyTargetsFromEnv({
      VELOG_PROXY_V3_TARGET: 'http://127.0.0.1:4011',
      VELOG_PROXY_CACHE_TARGET: 'http://127.0.0.1:4012/',
    });
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v3/graphql'), custom)?.href).toBe(
      'http://127.0.0.1:4011/graphql',
    );
    expect(
      rewriteProxyUrl(new URL('http://localhost/proxy/cache/api/trending-posts?timeframe=day'), custom)?.href,
    ).toBe('http://127.0.0.1:4012/api/trending-posts?timeframe=day');
    expect(custom.cache).toBe('http://127.0.0.1:4012');
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v3extra'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/cacheextra'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v4/graphql'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy'), targets)).toBeNull();
    expect(proxyTargetsFromEnv({}).v3).toBe(DEFAULT_V3_TARGET);
    expect(proxyTargetsFromEnv({}).cache).toBe(DEFAULT_CACHE_TARGET);
  });
});

describe('sanitizeSetCookie', () => {
  test('drops Domain and Secure and downgrades SameSite=None for localhost HTTP', () => {
    expect(
      sanitizeSetCookie('access_token=abc; Domain=.velog.io; Path=/; HttpOnly; Secure; SameSite=None'),
    ).toBe('access_token=abc; Path=/; HttpOnly; SameSite=Lax');
    expect(sanitizeSetCookie('refresh_token=xyz; Domain=v3.velog.io; SameSite=Strict')).toBe(
      'refresh_token=xyz; SameSite=Strict',
    );
    expect(sanitizeSetCookie('id=1; samesite=none')).toBe('id=1; SameSite=Lax');
    expect(sanitizeSetCookie('id=1; SameSite="None"')).toBe('id=1; SameSite=Lax');
    expect(sanitizeSetCookie('id=1; Secure')).toBe('id=1');
    expect(sanitizeSetCookie('id=1')).toBe('id=1');
  });
});

describe('proxy header builders', () => {
  test('strips hop-by-hop headers and sets velog origin headers', () => {
    const incoming = new Headers({
      'Content-Type': 'application/json',
      Cookie: 'another_app=1; access_token=abc==; refresh_token=xyz; debug=1',
      Authorization: 'Bearer t',
      'Accept-Encoding': 'gzip, br',
      Host: 'localhost:3100',
      Connection: 'close, x-custom',
      'X-Custom': 'drop-me',
      Origin: 'http://localhost:3100',
      Referer: 'http://localhost:3100/recent',
      'User-Agent': 'browser',
      Accept: 'application/json',
    });
    const upstream = buildUpstreamRequestHeaders(incoming);
    expect(upstream.get('content-type')).toBe('application/json');
    expect(upstream.get('cookie')).toBe('access_token=abc==; refresh_token=xyz');
    expect(upstream.get('authorization')).toBe('Bearer t');
    expect(upstream.get('accept')).toBe('application/json');
    expect(upstream.get('accept-encoding')).toBeNull();
    expect(upstream.get('host')).toBeNull();
    expect(upstream.get('connection')).toBeNull();
    expect(upstream.get('x-custom')).toBeNull();
    expect(upstream.get('origin')).toBe(PROXY_ORIGIN);
    expect(upstream.get('referer')).toBe(PROXY_REFERER);
    expect(upstream.get('user-agent')).toBe(PROXY_USER_AGENT);
  });

  test('drops encoding length headers, sanitizes set-cookie, and reflects origin', () => {
    const upstream = new Headers({
      'content-type': 'application/json',
      'content-encoding': 'gzip',
      'content-length': '10',
      'transfer-encoding': 'chunked',
      'x-test': 'kept',
      vary: 'Accept',
    });
    upstream.append('set-cookie', 'access_token=abc; Domain=.velog.io; Path=/; Secure; HttpOnly; SameSite=None');
    upstream.append('set-cookie', 'refresh_token=xyz; Domain=velog.io; SameSite=Strict');
    const headers = buildProxyResponseHeaders(upstream, new Request('http://localhost:3100/proxy/v3/graphql', { headers: { Origin: 'http://localhost:3100' } }));
    expect(headers.get('content-encoding')).toBeNull();
    expect(headers.get('content-length')).toBeNull();
    expect(headers.get('transfer-encoding')).toBeNull();
    expect(headers.get('x-test')).toBe('kept');
    expect(headers.get('access-control-allow-origin')).toBe('http://localhost:3100');
    expect(headers.get('access-control-allow-credentials')).toBe('true');
    expect(headers.get('vary')?.toLowerCase()).toContain('origin');
    const cookies = headers.getSetCookie();
    expect(cookies).toEqual([
      'access_token=abc; Path=/; HttpOnly; SameSite=Lax',
      'refresh_token=xyz; SameSite=Strict',
    ]);
  });
});

describe('handleLocalProxy', () => {
  test('analytics only accepts view recording and preserves the 204 response', async () => {
    const url = 'http://localhost/proxy/analytics/v1/views';
    const body = JSON.stringify({ path: '/@user/slug', referrer: null });
    const response = await handleLocalProxy(new Request(url, {
      method: 'POST',
      headers: { Origin: 'http://localhost', Cookie: 'access_token=test', 'Content-Type': 'application/json' },
      body,
    }), {
      fetchImpl: async (input, init) => {
        const upstream = new Request(input, init);
        expect(upstream.url).toBe('https://analytics.velog.io/v1/views');
        expect(upstream.method).toBe('POST');
        expect(upstream.headers.get('origin')).toBe('https://velog.io');
        expect(upstream.headers.get('cookie')).toBe('access_token=test');
        expect(await upstream.text()).toBe(body);
        return new Response(null, { status: 204 });
      },
    });
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
    expect((await handleLocalProxy(new Request(url))).status).toBe(405);
    expect((await handleLocalProxy(new Request(url + '/stats'))).status).toBe(404);
  });

  test('forwards method, query, body, and selected headers', async () => {
    let seenUrl = '';
    let seenMethod = '';
    let seenHeaders: Headers | null = null;
    let seenBody = '';
    const response = await handleLocalProxy(
      new Request('http://localhost:3100/proxy/v3/graphql?q=react', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: 'a=1',
          Authorization: 'Bearer t',
          'Accept-Encoding': 'gzip',
          Origin: 'http://localhost:3100',
        },
        body: '{"query":"{ x }"}',
      }),
      {
        targets,
        fetchImpl: async (input, init) => {
          seenUrl = String(input);
          seenMethod = init?.method ?? '';
          seenHeaders = new Headers(init?.headers);
          const body = init?.body;
          if (body instanceof ArrayBuffer) seenBody = new TextDecoder().decode(body);
          else if (body instanceof Uint8Array) seenBody = new TextDecoder().decode(body);
          else seenBody = body == null ? '' : String(body);
          const headers = new Headers({ 'content-type': 'application/json', 'content-encoding': 'gzip' });
          headers.append(
            'set-cookie',
            'access_token=abc; Domain=.velog.io; Path=/; Secure; HttpOnly; SameSite=None',
          );
          return new Response('{"ok":true}', { status: 200, headers });
        },
      },
    );

    expect(seenUrl).toBe('https://v3.velog.io/graphql?q=react');
    expect(seenMethod).toBe('POST');
    expect(seenHeaders!.get('content-type')).toBe('application/json');
    expect(seenHeaders!.has('cookie')).toBe(false);
    expect(seenHeaders!.get('authorization')).toBe('Bearer t');
    expect(seenHeaders!.get('accept-encoding')).toBeNull();
    expect(seenHeaders!.get('origin')).toBe(PROXY_ORIGIN);
    expect(seenHeaders!.get('referer')).toBe(PROXY_REFERER);
    expect(seenBody).toBe('{"query":"{ x }"}');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.getSetCookie()).toEqual(['access_token=abc; Path=/; HttpOnly; SameSite=Lax']);
    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3100');
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
  });

  test('answers OPTIONS preflight without calling upstream', async () => {
    let called = false;
    const response = await handleLocalProxy(
      new Request('http://localhost:3100/proxy/v3/graphql', {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://127.0.0.1:3100',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type, authorization',
        },
      }),
      {
        targets,
        env: { VELOG_LOCAL_PROXY_ALLOWED_ORIGINS: 'http://127.0.0.1:3100' },
        fetchImpl: async () => {
          called = true;
          return new Response('nope');
        },
      },
    );
    expect(called).toBe(false);
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:3100');
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
    expect(response.headers.get('access-control-allow-headers')).toContain('authorization');
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
  });

  test('returns 404 JSON for unknown /proxy paths and 502 JSON when fetch fails', async () => {
    const missing = await handleLocalProxy(new Request('http://localhost:3100/proxy/nope', {
      headers: { Origin: 'http://localhost:3100' },
    }));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Not Found' });
    expect(missing.headers.get('access-control-allow-origin')).toBe('http://localhost:3100');

    const failed = await handleLocalProxy(new Request('http://localhost:3100/proxy/v3/graphql'), {
      targets,
      fetchImpl: async () => {
        throw new Error('connect ECONNREFUSED');
      },
    });
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'Bad Gateway' });
  });

  test('reads VELOG_PROXY targets from the provided env', async () => {
    let seen = '';
    await handleLocalProxy(new Request('http://127.0.0.1:3100/proxy/v3/graphql'), {
      env: { VELOG_PROXY_V3_TARGET: 'http://127.0.0.1:4011/' },
      fetchImpl: async (input) => {
        seen = String(input);
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      },
    });
    expect(seen).toBe('http://127.0.0.1:4011/graphql');

    await handleLocalProxy(
      new Request('http://127.0.0.1:3100/proxy/cache/api/trending-posts?timeframe=week&limit=3&offset=0'),
      {
        env: { VELOG_PROXY_CACHE_TARGET: 'https://cache.example/' },
        fetchImpl: async (input) => {
          seen = String(input);
          return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
        },
      },
    );
    expect(seen).toBe('https://cache.example/api/trending-posts?timeframe=week&limit=3&offset=0');
  });

  test('does not send a body for GET', async () => {
    let seenBody: BodyInit | null | undefined = 'unset';
    await handleLocalProxy(new Request('http://localhost:3100/proxy/v3/graphql'), {
      targets,
      fetchImpl: async (_input, init) => {
        seenBody = init?.body;
        return new Response(null, { status: 204 });
      },
    });
    expect(seenBody).toBeUndefined();
  });
});

describe('proxy boundaries', () => {
  const url = 'http://localhost/proxy/v3/graphql';

  test('requires the explicit server flag even with Vite enabled', async () => {
    for (const env of [{}, { VITE_VELOG_LOCAL_PROXY: '1' }, { VELOG_LOCAL_PROXY: 'true' }]) {
      const response = await proxy(new Request(url), { env, fetchImpl: async () => Response.json({}) });
      expect(response.status).toBe(404);
    }
  });

  test('rejects unauthorized requests and unsupported preflight headers before forwarding', async () => {
    let calls = 0;
    for (const method of ['POST', 'OPTIONS']) {
      const response = await handleLocalProxy(new Request(url, {
        method, headers: { Origin: 'https://other.example', 'Access-Control-Request-Method': 'POST' },
      }), { fetchImpl: async () => { calls++; return Response.json({}); } });
      expect(response.status).toBe(403);
      expect(response.headers.has('access-control-allow-origin')).toBe(false);
    }
    expect(calls).toBe(0);
    const response = await handleLocalProxy(new Request(url, {
      method: 'OPTIONS', headers: {
        Origin: 'http://localhost', 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type, x-private',
      },
    }));
    expect(response.status).toBe(403);
  });

  test('forwards only known read-only cache feeds and preserves pagination', async () => {
    const base = 'http://localhost/proxy/cache/api/';
    const calls: string[] = [];
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Response.json([]);
    };
    const paths = [
      'posts?cursor=a%2Bb', 'curated-posts?cursor=x', 'trending-posts?timeframe=week&limit=20&offset=20',
      'tag-posts?tag=react&limit=20', 'sponsored-feeds', 'categories',
    ];
    for (const path of paths) {
      expect((await handleLocalProxy(new Request(base + path), { fetchImpl })).status).toBe(200);
    }
    expect((await handleLocalProxy(new Request(base + 'posts/other'), { fetchImpl })).status).toBe(404);
    expect((await handleLocalProxy(new Request(base + 'posts', { method: 'POST' }), { fetchImpl })).status).toBe(405);
    expect(calls).toEqual(paths.map(path => 'https://cache.velcdn.com/api/' + path));
  });

  test('cache strips credentials in both directions and ignores upstream CORS', async () => {
    const response = await handleLocalProxy(new Request('http://localhost/proxy/cache/api/trending-posts', {
      headers: { Cookie: 'access_token=a', Authorization: 'Bearer test' },
    }), {
      fetchImpl: async (_, init) => {
        const headers = new Headers(init?.headers);
        expect(headers.has('cookie')).toBe(false);
        expect(headers.has('authorization')).toBe(false);
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return new Response('[]', { headers: {
          'Set-Cookie': 'access_token=bad', 'Access-Control-Allow-Origin': '*',
        } });
      },
    });
    expect(response.status).toBe(200);
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(response.headers.has('access-control-allow-origin')).toBe(false);
  });

  test('preserves secure session updates and rejects other cookies', () => {
    const upstream = new Headers();
    upstream.append('Set-Cookie', 'other=data; Secure');
    upstream.append('Set-Cookie', 'access_token=; Domain=.velog.io; Max-Age=0; Secure; HttpOnly; SameSite=None');
    for (const req of [
      new Request(url.replace('http:', 'https:')),
      new Request(url, { headers: { 'X-Forwarded-Proto': 'https' } }),
    ]) {
      expect(buildProxyResponseHeaders(upstream, req).getSetCookie()).toEqual([
        'access_token=; Max-Age=0; Secure; HttpOnly; SameSite=None',
      ]);
    }
  });

  test('forwards multipart post images and session cookies only to the v3 upload path', async () => {
    const url = 'http://localhost/proxy/v3/api/files/v3/upload';
    const form = new FormData();
    const size = 15 * 1024 * 1024;
    form.append('image', new File([new Uint8Array(size)], 'test.png', { type: 'image/png' }));
    form.append('type', 'post');
    const cookies = 'access_token=a; refresh_token=b';
    const req = new Request(url, { method: 'POST', headers: { Cookie: cookies }, body: form });
    const res = await handleLocalProxy(req, {
      fetchImpl: async (input, init) => {
        const upstream = new Request(input, init);
        expect(upstream.url).toBe('https://v3.velog.io/api/files/v3/upload');
        expect(upstream.headers.get('cookie')).toBe(cookies);
        const body = await upstream.formData();
        expect((body.get('image') as File).size).toBe(size);
        expect(body.get('type')).toBe('post');
        return Response.json({ path: 'https://velog.velcdn.com/images/test.png' });
      },
    });
    expect(res.status).toBe(200);
    expect((await handleLocalProxy(new Request(url))).status).toBe(405);
    expect((await handleLocalProxy(new Request(url + '/other'))).status).toBe(404);
  });

  test('rejects oversized declared and streamed requests', async () => {
    for (const req of [
      new Request(url, { method: 'POST', headers: { 'Content-Length': '10485761' } }),
      new Request(url, { method: 'POST', body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(10485760));
          controller.enqueue(new Uint8Array(1));
          controller.close();
        },
      }) }),
    ]) {
      const result = await handleLocalProxy(req, { fetchImpl: async () => Response.json({}) });
      expect(result.status).toBe(413);
    }
  });

  test('never clones JSON or logs authentication paths, queries or bodies', async () => {
    const original = console.error;
    const logs: string[] = [];
    let clones = 0;
    try {
      console.error = (...args) => logs.push(args.join(' '));
      for (const status of [200, 403]) {
        const upstream = Response.json({ errors: ['private'] }, { status });
        upstream.clone = () => { clones++; throw new Error(); };
        const req = new Request('http://localhost/proxy/v3/api/auth/v3/code/secret?token=hidden');
        const res = await handleLocalProxy(req, { fetchImpl: async () => upstream });
        expect(res.status).toBe(status);
      }
    } finally {
      console.error = original;
    }
    expect(clones).toBe(0);
    expect(logs.join()).toContain('403');
    expect(logs.join()).not.toMatch(/private|secret|hidden/);
  });
});

test('web REST routes forward only their declared methods and preflights', async () => {
  const base = 'http://localhost/proxy/v3/api/';
  const routes = {
    GET: ['auth/v3/code/code', 'auth/v3/social/profile', 'auth/v3/social/redirect/github',
      'posts/v3/search?keyword=react&sort=latest&cursor=next',
      'comments/v3/id/replies', 'posts/v3/id/history/latest', 'series/v3?username=writer&limit=20&cursor=last',
      'notifications/v3?limit=20&cursor=last&is_read=false', 'notifications/v3/not-noticed-count'],
    POST: ['auth/v3/sendmail', 'auth/v3/register/local', 'auth/v3/logout', 'auth/v3/social/register',
      'comments/v3', 'posts/v3/id/history', 'series/v3',
      'notifications/v3/noticed', 'notifications/v3/read', 'notifications/v3/read-all'],
    PATCH: ['comments/v3/id', 'series/v3/id'],
    DELETE: ['comments/v3/id', 'series/v3/id', 'posts/v3/id', 'notifications/v3'],
  };
  for (const [method, paths] of Object.entries(routes)) {
    for (const path of paths) {
      const headers = { Origin: 'http://localhost', 'Access-Control-Request-Method': method };
      const preflight = await handleLocalProxy(new Request(base + path, { method: 'OPTIONS', headers }));
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-methods')).toContain(method);
      const body = method === 'POST' || method === 'PATCH' ? '{"text":"test"}' : undefined;
      const response = await handleLocalProxy(new Request(base + path, { method, headers, body }), {
        fetchImpl: async (input, init) => {
          expect(String(input)).toBe('https://v3.velog.io/api/' + path);
          expect(init?.method).toBe(method);
          if (body) expect(await new Response(init?.body).text()).toBe(body);
          return new Response(null, { status: 204 });
        },
      });
      expect(response.status).toBe(204);
      expect((await handleLocalProxy(new Request(base + path, { method: 'PUT' }))).status).toBe(405);
    }
  }
  for (const path of ['tags/v3', 'auth/v3/unknown', 'series/v3/id/more', 'posts/v3/id/view', 'comments/v3/id/edit',
    'notifications/v3/unknown']) {
    expect((await handleLocalProxy(new Request(base + path))).status).toBe(404);
  }
});
