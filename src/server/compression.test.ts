import { describe, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { handleRequest } from '../../server';
import { compressResponse } from './compression';
import type { SsrCacheStore } from './ssrCache';

const html = '<article>안녕하세요</article>'.repeat(100);

function request(encoding?: string, method = 'GET', path = '/@writer/post') {
  return new Request('http://localhost' + path, {
    method,
    headers: encoding === undefined ? {} : { 'Accept-Encoding': encoding },
  });
}

function page(body = html) {
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function expectCompressed(response: Response, coding: 'br' | 'gzip', original = html) {
  expect(response.headers.get('Content-Encoding')).toBe(coding);
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(response.headers.get('Content-Length')).toBe(String(bytes.length));
  expect(bytes.length).toBeLessThan(Buffer.byteLength(original));
  const decode = coding === 'br' ? brotliDecompressSync : gunzipSync;
  expect(decode(bytes).toString()).toBe(original);
}

describe('response compression', () => {
  for (const [header, expected] of [
    ['br', 'br'],
    ['gzip', 'gzip'],
    ['gzip, BR;q=0.1', 'br'],
    ['gzip;q=0, br', 'br'],
    ['br; Q=0.000, gzip;q=0.5', 'gzip'],
    ['br;q=0, *', 'gzip'],
    ['*;q=0, gzip', 'gzip'],
    ['br;q=0, gzip;q=0, *', null],
    ['identity, deflate', null],
    [undefined, null],
  ] as const) {
    test(`negotiates ${header ?? 'absent header'}`, async () => {
      const response = await compressResponse(request(header), page());
      expect(response.headers.get('Vary')).toBe('Accept-Encoding');
      if (expected) return expectCompressed(response, expected);
      expect(response.headers.has('Content-Encoding')).toBe(false);
      expect(await response.text()).toBe(html);
    });
  }

  for (const type of [
    'text/css', 'text/plain', 'text/markdown', 'text/xml', 'text/javascript',
    'application/javascript', 'application/json', 'application/xml', 'image/svg+xml',
    'application/rss+xml', 'application/atom+xml',
  ]) {
    test(`compresses ${type} at exactly 1024 bytes`, async () => {
      const body = 'é'.repeat(512);
      const response = new Response(body, { headers: {
        'Content-Type': type + '; charset=utf-8', 'Content-Length': '1024',
      } });
      await expectCompressed(await compressResponse(request('gzip'), response), 'gzip', body);
    });
  }

  test('preserves existing Vary tokens, cookies and status', async () => {
    for (const vary of ['Accept, Cookie', 'Cookie, accept-encoding', '*']) {
      const response = new Response(html, { status: 403, headers: { 'Content-Type': 'text/html', Vary: vary } });
      response.headers.append('Set-Cookie', 'a=1');
      response.headers.append('Set-Cookie', 'b=2');
      const result = await compressResponse(request('br'), response);
      expect(result.status).toBe(403);
      expect(result.headers.get('Vary')).toBe(vary === 'Accept, Cookie' ? vary + ', Accept-Encoding' : vary);
      expect(result.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
      await expectCompressed(result, 'br');
    }
  });

  test('skips empty, small and incompressible bodies', async () => {
    for (const bytes of [Buffer.alloc(0), Buffer.alloc(1023), randomBytes(2048)]) {
      const response = new Response(bytes, { headers: { 'Content-Type': 'text/plain' } });
      const result = await compressResponse(request('gzip'), response);
      expect(result.headers.has('Content-Encoding')).toBe(false);
      expect(Buffer.from(await result.arrayBuffer())).toEqual(bytes);
    }
  });

  test('leaves binary types, bodyless statuses and encoded responses untouched', async () => {
    for (const type of ['image/png', 'font/woff2']) {
      const response = new Response(html, { headers: { 'Content-Type': type } });
      expect(await compressResponse(request('br'), response)).toBe(response);
    }
    for (const status of [204, 304]) {
      const response = new Response(null, { status, headers: { 'Content-Type': 'text/plain' } });
      expect(await compressResponse(request('gzip'), response)).toBe(response);
    }
    const encoded = new Response(gzipSync(randomBytes(2048)), {
      headers: { 'Content-Type': 'text/plain', 'Content-Encoding': 'gzip' },
    });
    expect(await compressResponse(request('br'), encoded)).toBe(encoded);
    expect(encoded.bodyUsed).toBe(false);
  });

  test('HEAD cancels the underlying stream without reading it', async () => {
    let cancelled = false;
    const stream = new ReadableStream({ cancel() { cancelled = true; } });
    const response = new Response(stream, { headers: { 'Content-Type': 'text/plain', Vary: 'Cookie' } });
    const result = await compressResponse(request('br', 'HEAD'), response);
    expect(cancelled).toBe(true);
    expect(result.body).toBeNull();
    expect(result.headers.get('Content-Encoding')).toBeNull();
    expect(result.headers.get('Vary')).toBe('Cookie, Accept-Encoding');
  });
});

test('SSR stores raw HTML once and negotiates each MISS, HIT and HEAD independently', async () => {
  const values: string[] = [];
  const store: SsrCacheStore = {
    async get() { return values[0] ?? null; },
    async set(_, value) { values.push(value); },
  };
  const ssr = { fetch: async () => page() };
  const get = (req: Request) => handleRequest(req, false, ssr, { env: {}, ssrCache: { store } });
  for (const [state, coding] of [['MISS', 'br'], ['HIT', 'gzip']] as const) {
    const response = await get(request(coding));
    expect(response.headers.get('X-Velog-Cache')).toBe(state);
    expect(response.headers.get('X-Velog-SSR-Cache')).toBe(state);
    expect(response.headers.get('Vary')).toBe('Accept, Accept-Encoding');
    await expectCompressed(response, coding);
  }
  expect(values).toHaveLength(1);
  const entry = JSON.parse(values[0]);
  expect(Buffer.from(entry.body, 'base64').toString()).toBe(html);
  expect(new Headers(entry.headers).has('Content-Encoding')).toBe(false);
  expect(await (await get(request())).text()).toBe(html);
  const head = await get(request('br', 'HEAD'));
  expect(head.headers.get('X-Velog-SSR-Cache')).toBe('HIT');
  expect(head.headers.get('Vary')).toBe('Accept, Accept-Encoding');
  expect(head.headers.has('Content-Encoding')).toBe(false);
  expect(head.body).toBeNull();
});

test('compressible HTML over 1 MiB still exceeds the SSR cache cap', async () => {
  const large = 'a'.repeat(1024 * 1024 + 1);
  let writes = 0;
  const store: SsrCacheStore = { async get() { return null; }, async set() { writes++; } };
  const result = await handleRequest(request('gzip'), false, { fetch: async () => page(large) },
    { env: {}, ssrCache: { store } });
  await expectCompressed(result, 'gzip', large);
  expect(writes).toBe(0);
});

test('static files retain their cache policies through compression and HEAD', async () => {
  const path = '/assets/test-' + crypto.randomUUID() + '.js';
  const created = mkdirSync('public/assets', { recursive: true });
  const ssr = { fetch: async () => { throw new Error('Unexpected SSR'); } };
  const body = 'console.log("static");'.repeat(100);
  writeFileSync('public' + path, body);
  try {
    const asset = await handleRequest(request('br', 'GET', path), false, ssr);
    expect(asset.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    await expectCompressed(asset, 'br', body);
    const head = await handleRequest(request('gzip', 'HEAD', path), false, ssr);
    expect(head.body).toBeNull();
    expect(head.headers.get('Vary')).toBe('Accept-Encoding');
    expect(head.headers.has('Content-Encoding')).toBe(false);
    const icon = await handleRequest(request('gzip', 'GET', '/favicon.ico'), false, ssr);
    expect(icon.headers.get('Cache-Control')).toBe('public, max-age=3600');
  } finally {
    unlinkSync('public' + path);
    if (created) rmdirSync('public/assets');
  }
});
