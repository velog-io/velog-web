import { isLocalProxyActive } from '@/lib/graphql/client';
import { postView } from '@/lib/graphql/post';

async function sendAnalyticsView(pathname: string, referrer: string) {
  const host = isLocalProxyActive() ? '/proxy/analytics' : 'https://analytics.velog.io';
  await fetch(`${host}/v1/views`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // The API expects a literal @ and decodes the slug itself.
      path: pathname.replace(/^\/%40/, '/@'),
      referrer: /^https?:\/\//i.test(referrer) ? referrer : null,
    }),
  });
}

export async function recordPostView(id: string, pathname: string, referrer: string) {
  // Both counters are best effort and must work independently.
  await Promise.allSettled([postView(id), sendAnalyticsView(pathname, referrer)]);
}
