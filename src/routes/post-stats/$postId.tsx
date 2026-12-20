import { createFileRoute } from '@tanstack/react-router';
import { PostStatsView } from '@/features/stats/PostStatsView';
import { requireStatsEnabled, STATS_ENABLED } from '@/features/stats/availability';
import { periodSearch } from '@/features/stats/model';
import { noIndexHead } from '@/lib/seo/geo';

export const Route = createFileRoute('/post-stats/$postId')({
  beforeLoad: requireStatsEnabled,
  validateSearch: STATS_ENABLED ? periodSearch : undefined,
  head: () => noIndexHead('포스트 통계 - velog'),
  component: PostStatsRoute,
});

function PostStatsRoute() {
  return <PostStatsView postId={Route.useParams().postId} {...Route.useSearch()} />;
}
