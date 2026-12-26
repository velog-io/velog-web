import { siteHead } from '@/lib/seo/geo';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getInitialTrendingPage } from '@/features/home/sponsorship';
import { type TrendingTimeframe } from '@/lib/graphql/v3';
import { categoryName, homeSearch, validateHomeLocation, homeCategoryHead, loadCategorizedPage } from '@/features/home/categories';

const VALID_TIMEFRAMES = new Set<TrendingTimeframe>(['day', 'week', 'month', 'year']);

const fetchTrendingByTimeframeSSR = createServerFn({ method: 'GET' })
  .validator((data: { timeframe: string; category?: string }) => data)
  .handler(async ({ data }) => {
    if (!VALID_TIMEFRAMES.has(data.timeframe as TrendingTimeframe)) {
      return null;
    }
    const timeframe = data.timeframe as TrendingTimeframe;
    const category = categoryName(data.category);
    const page = await loadCategorizedPage(category, () => getInitialTrendingPage(timeframe, category));
    return { timeframe, ...page };
  });

export const Route = createFileRoute('/trending/$timeframe')({
  shouldReload: shouldReloadFeed,
  validateSearch: homeSearch,
  beforeLoad: context => {
    validateHomeLocation(context);
    if (context.params.timeframe === 'week') {
      throw redirect({ to: '/', search: { category: context.search.category }, replace: true, statusCode: 308 });
    }
  },
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: async ({ params, deps }) => {
    const result = await fetchTrendingByTimeframeSSR({ data: { timeframe: params.timeframe, ...deps } });
    if (!result) throw notFound();
    return result;
  },
  head: ({ loaderData, match }) => {
    const timeframe = loaderData?.timeframe ?? 'week';
    const period = { day: '오늘', week: '이번 주', month: '이번 달', year: '올해' }[timeframe];
    const path = timeframe === 'week' ? '/' : '/trending/' + timeframe;
    const title = period + ' 트렌딩 - velog';
    const description = period + ' 벨로그에서 인기 있는 개발 포스트를 만나보세요.';
    return homeCategoryHead(path, title, description, match.search.category) ?? siteHead(path, title, description);
  },
  component: TrendingTimeframeRoute,
});

function TrendingTimeframeRoute() {
  const { timeframe, posts, source, count, sponsorship, categories } = Route.useLoaderData();
  const { category } = Route.useSearch();
  return (
    <div>
      <Header />
      <HomeFeedView mode="trending" timeframe={timeframe} category={category} categories={categories} initialPosts={posts} source={source} count={count} sponsorship={sponsorship} />
    </div>
  );
}
