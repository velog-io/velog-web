import { createFileRoute } from '@tanstack/react-router';
import { PostStatsView } from '@/features/stats/PostStatsView';
import { noIndexHead } from '@/lib/seo/geo';

export const Route = createFileRoute('/stats')({
  validateSearch: (search: Record<string, unknown>): { postId?: string } => ({
    postId: typeof search.postId === 'string' && search.postId ? search.postId : undefined,
  }),
  head: () => noIndexHead('내 통계 - velog'),
  component: StatsRoute,
});

function StatsRoute() {
  return <PostStatsView {...Route.useSearch()} />;
}
