import { expect, test } from 'bun:test';
import { proxySitemap } from './sitemap';

for (const method of ['GET', 'HEAD']) {
  test(`sitemap ${method} preserves the nested path and user agent only`, async () => {
    const req = new Request('https://velog.io/sitemap/posts/1.xml', {
      method, headers: { 'User-Agent': 'crawler', Cookie: 'secret' },
    });
    const response = await proxySitemap(req, 'posts/1.xml', async (url, init) => {
      expect(String(url)).toBe('https://cache.velcdn.com/sitemap/posts/1.xml');
      expect(init?.method).toBe(method);
      expect(init?.headers).toEqual({ 'User-Agent': 'crawler' });
      return new Response('<xml/>');
    });
    expect(response.headers.get('content-type')).toBe('application/xml');
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600, s-maxage=3600');
    expect(await response.text()).toBe(method === 'HEAD' ? '' : '<xml/>');
  });
}

test('blocks traversal and distinguishes upstream errors from network failures', async () => {
  const req = new Request('https://velog.io/sitemap/test');
  for (const path of ['../x', 'posts/../x', '%2e%2e/x', '..\\x']) {
    expect((await proxySitemap(req, path, async () => new Response('unexpected'))).status).toBe(404);
  }
  const missing = await proxySitemap(req, 'bad', async () => new Response(null, { status: 502 }));
  expect(missing.status).toBe(404);
  expect(await missing.text()).toBe('Not Found');
  expect((await proxySitemap(req, 'bad', async () => { throw new Error('offline'); })).status).toBe(500);
});
