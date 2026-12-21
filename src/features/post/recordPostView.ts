import { isLocalProxyActive } from '@/lib/graphql/client';

export async function recordPostView(pathname: string, referrer: string) {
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
  }).catch(() => {
    // Analytics failures should not interrupt reading.
  });
}
