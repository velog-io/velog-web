import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getInitialTrendingPage } from '@/features/home/sponsorship';
import { categoryName, homeSearch, validateHomeLocation, homeCategoryHead, loadCategorizedPage } from '@/features/home/categories';

const fetchHomeTrendingSSR = createServerFn({ method: 'GET' }).validator((data: { category?: string }) => data).handler(async ({ data }) => {
  const category = categoryName(data.category);
  return loadCategorizedPage(category, () => getInitialTrendingPage('week', category));
});

export const Route = createFileRoute('/')({
  shouldReload: shouldReloadFeed,
  validateSearch: homeSearch,
  beforeLoad: validateHomeLocation,
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: ({ deps }) => fetchHomeTrendingSSR({ data: deps }),
  head: ({ match }) => homeCategoryHead('/', '트렌딩 - velog', '이번 주 인기 포스트를 만나보세요.', match.search.category) ?? siteHead(),
  component: HomeRoute,
});

function HomeRoute() {
  const { posts, source, count, sponsorship, categories } = Route.useLoaderData();
  const { category } = Route.useSearch();
  return (
    <div>
      <Header />
      <HomeFeedView mode="trending" timeframe="week" category={category} categories={categories} initialPosts={posts} source={source} count={count} sponsorship={sponsorship} />
    </div>
  );
}
