import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getCachedCuratedPosts } from '@/lib/api/cachedApi';
import { categoryName, homeSearch, validateHomeLocation, homeCategoryHead, loadCategorizedPage } from '@/features/home/categories';

const fetchCuratedSSR = createServerFn({ method: 'GET' }).validator((data: { category?: string }) => data).handler(async ({ data }) => {
  const category = categoryName(data.category);
  return loadCategorizedPage(category, () => getCachedCuratedPosts({ category }));
});

export const Route = createFileRoute('/curated')({
  shouldReload: shouldReloadFeed,
  validateSearch: homeSearch,
  beforeLoad: validateHomeLocation,
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: ({ deps }) => fetchCuratedSSR({ data: deps }),
  head: ({ match }) => homeCategoryHead('/curated', '추천 포스트 - velog', '추천 포스트들을 읽어보세요.', match.search.category)
    ?? siteHead('/curated', '추천 포스트 - velog', '벨로그에서 엄선한 추천 포스트들을 읽어보세요.'),
  component: CuratedRoute,
});

function CuratedRoute() {
  const { posts, categories } = Route.useLoaderData();
  const { category } = Route.useSearch();
  return (
    <div>
      <Header />
      <HomeFeedView mode="curated" category={category} categories={categories} initialPosts={posts} />
    </div>
  );
}
