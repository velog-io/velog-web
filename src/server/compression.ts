import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const MIN_BYTES = 1024;
const COMPRESSIBLE_TYPES = new Set([
  'application/javascript',
  'application/json',
  'application/xml',
  'application/rss+xml',
  'application/atom+xml',
  'image/svg+xml',
]);

function selectEncoding(header: string | null): 'br' | 'gzip' | null {
  if (!header) return null;
  const allowed = new Map<string, boolean>();
  for (const item of header.toLowerCase().split(',')) {
    const [name, ...params] = item.trim().split(/\s*;\s*/);
    const weight = params.find(param => /^q\s*=/.test(param));
    const q = weight === undefined ? 1 : Number(weight.split('=')[1]);
    allowed.set(name, q > 0 && q <= 1);
  }
  // Explicit exclusions take precedence over a wildcard.
  for (const coding of ['br', 'gzip'] as const) {
    if (allowed.get(coding) ?? allowed.get('*')) return coding;
  }
  return null;
}

export async function compressResponse(request: Request, response: Response): Promise<Response> {
  const head = request.method === 'HEAD';
  if (head && response.body) {
    void response.body.cancel().catch(() => {});
    response = new Response(null, response);
  }

  const { status, statusText } = response;
  if (status < 200 || status === 204 || status === 304 || response.headers.has('content-encoding')) {
    return response;
  }

  const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (!type || (!type.startsWith('text/') && !COMPRESSIBLE_TYPES.has(type))) return response;

  // Identity responses must vary too, even when the client sent no Accept-Encoding.
  const headers = new Headers(response.headers);
  const vary = headers.get('vary')?.toLowerCase().split(/\s*,\s*/);
  if (!vary?.includes('*') && !vary?.includes('accept-encoding')) {
    headers.append('Vary', 'Accept-Encoding');
  }

  const encoding = selectEncoding(request.headers.get('accept-encoding'));
  const length = headers.get('content-length');
  if (head || !response.body || !encoding || (length !== null && Number(length) < MIN_BYTES)) {
    return new Response(response.body, { status, statusText, headers });
  }

  // Read downstream of the SSR cache tap so it always receives the original HTML.
  const raw = Buffer.from(await response.arrayBuffer());
  let body = raw;
  if (raw.length >= MIN_BYTES) {
    const compressed = encoding === 'br'
      ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } })
      : gzipSync(raw, { level: 6 });
    if (compressed.length < raw.length) {
      body = compressed;
      headers.set('Content-Encoding', encoding);
    }
  }
  headers.delete('Transfer-Encoding');
  headers.set('Content-Length', String(body.length));
  return new Response(body, { status, statusText, headers });
}
