import { redirect } from '@tanstack/react-router';

// Only controls the author-facing reports. Page view tracking stays active.
export const STATS_ENABLED = false;

export function requireStatsEnabled() {
  if (!STATS_ENABLED) throw redirect({ to: '/', replace: true });
}
