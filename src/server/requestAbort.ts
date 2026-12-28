export function handleRequestAbort({ signal }: Request, error: unknown): Response {
  if (signal.aborted && error === signal.reason && error instanceof DOMException && error.name === 'AbortError') {
    return new Response(null, { status: 499, headers: { 'Cache-Control': 'no-store' } });
  }
  throw error;
}
