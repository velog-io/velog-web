import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_CACHE_TARGET,
  DEFAULT_V2_TARGET,
  DEFAULT_V3_TARGET,
  PROXY_ORIGIN,
  PROXY_REFERER,
  PROXY_USER_AGENT,
  buildPreflightHeaders,
  buildProxyResponseHeaders,
  buildUpstreamRequestHeaders,
  handleLocalProxy,
  proxyTargetsFromEnv,
  rewriteProxyUrl,
  sanitizeSetCookie,
} from './localProxy';

const targets = { v2: DEFAULT_V2_TARGET, v3: DEFAULT_V3_TARGET, cache: DEFAULT_CACHE_TARGET };

describe('rewriteProxyUrl', () => {
  test('maps /proxy/v2 and /proxy/v3 onto the upstream origin', () => {
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v2/graphql'), targets)?.href).toBe(
      'https://v2.velog.io/graphql',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v2'), targets)?.href).toBe(
      'https://v2.velog.io/',
    );
    expect(rewriteProxyUrl(new URL('http://localhost:3100/proxy/v2/'), targets)?.href).toBe(
      'https://v2.velog.io/',
    );
    expect(
      rewriteProxyUrl(new URL('http://localhost:3100/proxy/v3/graphql?x=1&y=two'), targets)?.href,
    ).toBe('https://v3.velog.io/graphql?x=1&y=two');
    expect(
      rewriteProxyUrl(
        new URL('http://localhost:3100/proxy/v2/api/v2/auth/code/a%20b?next=%2Fhome'),
        targets,
      )?.href,
    ).toBe('https://v2.velog.io/api/v2/auth/code/a%20b?next=%2Fhome');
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
      VELOG_PROXY_V2_TARGET: 'http://127.0.0.1:4010/',
      VELOG_PROXY_V3_TARGET: 'http://127.0.0.1:4011',
      VELOG_PROXY_CACHE_TARGET: 'http://127.0.0.1:4012/',
    });
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v2/graphql'), custom)?.href).toBe(
      'http://127.0.0.1:4010/graphql',
    );
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v3/graphql'), custom)?.href).toBe(
      'http://127.0.0.1:4011/graphql',
    );
    expect(
      rewriteProxyUrl(new URL('http://localhost/proxy/cache/api/trending-posts?timeframe=day'), custom)?.href,
    ).toBe('http://127.0.0.1:4012/api/trending-posts?timeframe=day');
    expect(custom.v2).toBe('http://127.0.0.1:4010');
    expect(custom.cache).toBe('http://127.0.0.1:4012');
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v2extra'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/cacheextra'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy/v4/graphql'), targets)).toBeNull();
    expect(rewriteProxyUrl(new URL('http://localhost/proxy'), targets)).toBeNull();
    expect(proxyTargetsFromEnv({}).v2).toBe(DEFAULT_V2_TARGET);
    expect(proxyTargetsFromEnv({}).v3).toBe(DEFAULT_V3_TARGET);
    expect(proxyTargetsFromEnv({}).cache).toBe(DEFAULT_CACHE_TARGET);
  });
});

describe('sanitizeSetCookie', () => {
  test('drops Domain and Secure and downgrades SameSite=None for localhost HTTP', () => {
    expect(
      sanitizeSetCookie('access_token=abc; Domain=.velog.io; Path=/; HttpOnly; Secure; SameSite=None'),
    ).toBe('access_token=abc; Path=/; HttpOnly; SameSite=Lax');
    expect(sanitizeSetCookie('refresh_token=xyz; Domain=v2.velog.io; SameSite=Strict')).toBe(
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
      Cookie: 'a=1',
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
    expect(upstream.get('cookie')).toBe('a=1');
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
    const headers = buildProxyResponseHeaders(upstream, 'http://localhost:3100');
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
    expect(buildPreflightHeaders(new Request('http://localhost/proxy/v2/graphql')).get('access-control-allow-origin')).toBeNull();
  });
});

describe('handleLocalProxy', () => {
  test('forwards method, query, body, and selected headers', async () => {
    let seenUrl = '';
    let seenMethod = '';
    let seenHeaders: Headers | null = null;
    let seenBody = '';
    const response = await handleLocalProxy(
      new Request('http://localhost:3100/proxy/v2/graphql?q=react', {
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

    expect(seenUrl).toBe('https://v2.velog.io/graphql?q=react');
    expect(seenMethod).toBe('POST');
    expect(seenHeaders!.get('content-type')).toBe('application/json');
    expect(seenHeaders!.get('cookie')).toBe('a=1');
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

    const failed = await handleLocalProxy(new Request('http://localhost:3100/proxy/v2/graphql'), {
      targets,
      fetchImpl: async () => {
        throw new Error('connect ECONNREFUSED');
      },
    });
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'Bad Gateway', message: 'connect ECONNREFUSED' });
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
    await handleLocalProxy(new Request('http://localhost:3100/proxy/v2/graphql'), {
      targets,
      fetchImpl: async (_input, init) => {
        seenBody = init?.body;
        return new Response(null, { status: 204 });
      },
    });
    expect(seenBody).toBeUndefined();
  });
});
