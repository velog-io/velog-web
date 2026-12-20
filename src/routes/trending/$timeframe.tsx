import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getTrendingPage } from '@/lib/api/cachedApi';
import { type TrendingTimeframe } from '@/lib/graphql/v3';

const VALID_TIMEFRAMES = new Set<TrendingTimeframe>(['day', 'week', 'month', 'year']);

const fetchTrendingByTimeframeSSR = createServerFn({ method: 'GET' })
  .validator((data: { timeframe: string }) => data)
  .handler(async ({ data }) => {
    if (!VALID_TIMEFRAMES.has(data.timeframe as TrendingTimeframe)) {
      return null;
    }
    const timeframe = data.timeframe as TrendingTimeframe;
    const page = await getTrendingPage({ timeframe, limit: 20, offset: 0 });
    return { timeframe, ...page };
  });

export const Route = createFileRoute('/trending/$timeframe')({
  loader: async ({ params }) => {
    const result = await fetchTrendingByTimeframeSSR({ data: { timeframe: params.timeframe } });
    if (!result) throw notFound();
    return result;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: '트렌딩 (' + (loaderData?.timeframe ?? 'week') + ') - velog' }],
  }),
  component: TrendingTimeframeRoute,
});

function TrendingTimeframeRoute() {
  const { timeframe, posts, source, count } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView key={timeframe} mode="trending" timeframe={timeframe} initialPosts={posts} source={source} count={count} />
    </div>
  );
}
