import { createFileRoute } from '@tanstack/react-router';
import { PostStatsView } from '@/features/stats/PostStatsView';
import { requireStatsEnabled, STATS_ENABLED } from '@/features/stats/availability';
import { statsSearch } from '@/features/stats/model';
import { noIndexHead } from '@/lib/seo/geo';

export const Route = createFileRoute('/stats')({
  beforeLoad: requireStatsEnabled,
  validateSearch: STATS_ENABLED ? statsSearch : undefined,
  head: () => noIndexHead('내 통계 - velog'),
  component: StatsRoute,
});

function StatsRoute() {
  return <PostStatsView {...Route.useSearch()} />;
}
