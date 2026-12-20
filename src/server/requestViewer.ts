import { fetchViewer, type Viewer } from '@/lib/currentViewer';
import { hasSessionCookie } from '@/lib/api/sessionCookies';

// Root and page loaders run in parallel. Never share identities across requests.
const viewers = new WeakMap<Request, Promise<Viewer | null>>();

export function requestViewer(request: Request): Promise<Viewer | null> {
  const cookie = request.headers.get('cookie');
  if (!cookie || !hasSessionCookie(cookie)) return Promise.resolve(null);
  const pending = viewers.get(request);
  if (pending) return pending;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(1500)]);
  const lookup = fetchViewer(cookie, signal);
  viewers.set(request, lookup);
  return lookup;
}

// Client-side navigations can call a page loader without running the root loader.
// In that case, skip sharing rather than making a second auth request.
export function viewerForPublicCache(request: Request) {
  if (!hasSessionCookie(request.headers.get('cookie'))) return null;
  return viewers.get(request)?.catch(() => undefined);
}
