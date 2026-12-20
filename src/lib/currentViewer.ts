import { getV3CurrentUser } from '@/lib/graphql/v3';

// Share concurrent mount effects without caching a session across navigations.
let pending: ReturnType<typeof getV3CurrentUser> | undefined;

export function getBrowserViewer() {
  if (typeof window === 'undefined') throw new Error('Viewer lookup requires a browser');
  return pending ??= getV3CurrentUser().finally(() => {
    pending = undefined;
  });
}
