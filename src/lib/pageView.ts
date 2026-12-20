// The initial document was counted on the server. In-app navigations only need
// the gate decision, not another SSR render or a second copy of the document.
let previous = typeof window === 'undefined' ? '' : window.location.pathname + window.location.search;

export async function checkPageView({ pathname, searchStr }: { pathname: string; searchStr: string }) {
  const path = pathname + searchStr;
  if (path === previous) return false;
  previous = path;
  try {
    const url = new URL(window.location.origin);
    url.pathname = pathname;
    const response = await fetch(url, {
      headers: { 'X-Velog-Pageview': '1', Accept: 'text/html' },
      cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    return path === previous && (response.status === 429 || response.status === 403);
  } catch {
    // Preserve navigation during outages, consistent with the server's Redis fallback.
    return false;
  }
}
