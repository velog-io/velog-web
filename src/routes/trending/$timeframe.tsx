import { siteHead } from '@/lib/seo/geo';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getInitialTrendingPage } from '@/features/home/sponsorship';
import { type TrendingTimeframe } from '@/lib/graphql/v3';

const VALID_TIMEFRAMES = new Set<TrendingTimeframe>(['day', 'week', 'month', 'year']);

const fetchTrendingByTimeframeSSR = createServerFn({ method: 'GET' })
  .validator((data: { timeframe: string }) => data)
  .handler(async ({ data }) => {
    if (!VALID_TIMEFRAMES.has(data.timeframe as TrendingTimeframe)) {
      return null;
    }
    const timeframe = data.timeframe as TrendingTimeframe;
    const page = await getInitialTrendingPage(timeframe);
    return { timeframe, ...page };
  });

export const Route = createFileRoute('/trending/$timeframe')({
  shouldReload: shouldReloadFeed,
  loader: async ({ params }) => {
    const result = await fetchTrendingByTimeframeSSR({ data: { timeframe: params.timeframe } });
    if (!result) throw notFound();
    return result;
  },
  head: ({ loaderData }) => {
    const timeframe = loaderData?.timeframe ?? 'week';
    const period = { day: '오늘', week: '이번 주', month: '이번 달', year: '올해' }[timeframe];
    return siteHead('/trending/' + timeframe, '트렌딩 (' + timeframe + ') - velog',
      period + ' 벨로그에서 인기 있는 개발 포스트를 만나보세요.');
  },
  component: TrendingTimeframeRoute,
});

function TrendingTimeframeRoute() {
  const { timeframe, posts, source, count, sponsorship } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView key={timeframe} mode="trending" timeframe={timeframe} initialPosts={posts} source={source} count={count} sponsorship={sponsorship} />
    </div>
  );
}
