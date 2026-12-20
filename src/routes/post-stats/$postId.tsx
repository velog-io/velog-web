import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { PostStatsView } from '@/features/stats/PostStatsView';
import { getPostStats } from '@/lib/graphql/post';

const fetchStatsSSR = createServerFn({ method: 'GET' })
  .validator((data: { postId: string }) => data)
  .handler(async ({ data }) => {
    const cookie = getRequestHeader('cookie') ?? undefined;
    try {
      const stats = await getPostStats(data.postId, cookie);
      return { postId: data.postId, stats };
    } catch {
      return { postId: data.postId, stats: null };
    }
  });

export const Route = createFileRoute('/post-stats/$postId')({
  loader: ({ params }) => fetchStatsSSR({ data: { postId: params.postId } }),
  head: () => noIndexHead('포스트 통계 - velog'),
  component: PostStatsRoute,
});

function PostStatsRoute() {
  const { postId, stats } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <PostStatsView postId={postId} stats={stats} />
    </div>
  );
}
