import type { ResolvedTheme } from '@/lib/theme';

const origin = 'https://analytics.velog.io';

export function dashboardUrl(theme: ResolvedTheme, postId?: string) {
  const url = new URL('/dashboard', origin);
  url.searchParams.set('theme', theme);
  if (postId) url.searchParams.set('postId', postId);
  return url.href;
}

export function dashboardHeight(
  event: Pick<MessageEvent, 'origin' | 'source' | 'data'>,
  source: Window | null | undefined,
) {
  if (!source || event.origin !== origin || event.source !== source) return null;
  if (event.data?.type !== 'velog-analytics:resize') return null;
  const height: unknown = event.data.height;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0 || height > 1_000_000) return null;
  return Math.ceil(height);
}

export function sendDashboardTheme(target: Window | null | undefined, theme: ResolvedTheme) {
  target?.postMessage({ type: 'velog-analytics:theme', theme }, origin);
}
