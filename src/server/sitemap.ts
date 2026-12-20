import type { FetchLike } from './turnstileGate';

export async function proxySitemap(request: Request, path: string, fetchImpl: FetchLike = fetch) {
  const head = request.method === 'HEAD';
  const missing = () => new Response(head ? null : 'Not Found', { status: 404 });
  if (!head && request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (!path || path.includes('..') || /[\\%]/.test(path)) return missing();

  const encoded = path.split('/').map(encodeURIComponent).join('/');
  try {
    const upstream = await fetchImpl(`https://cache.velcdn.com/sitemap/${encoded}`, {
      method: request.method,
      headers: { 'User-Agent': request.headers.get('user-agent') ?? '' },
    });
    if (!upstream.ok) {
      void upstream.body?.cancel();
      return missing();
    }
    return new Response(head ? null : await upstream.arrayBuffer(), {
      headers: {
        'Content-Type': 'application/xml',
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    });
  } catch {
    return new Response(head ? null : 'Internal Server Error', { status: 500 });
  }
}
