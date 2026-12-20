import { createFileRoute } from '@tanstack/react-router';
import { PostStatsView } from '@/features/stats/PostStatsView';
import { statsSearch } from '@/features/stats/model';
import { noIndexHead } from '@/lib/seo/geo';

export const Route = createFileRoute('/stats')({
  validateSearch: statsSearch,
  head: () => noIndexHead('내 통계 - velog'),
  component: StatsRoute,
});

function StatsRoute() {
  return <PostStatsView {...Route.useSearch()} />;
}
