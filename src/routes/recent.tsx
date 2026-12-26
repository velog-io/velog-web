import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getCachedRecentPosts } from '@/lib/api/cachedApi';
import { categoryName, homeSearch, validateHomeLocation, homeCategoryHead, loadCategorizedPage } from '@/features/home/categories';

const fetchRecentSSR = createServerFn({ method: 'GET' }).validator((data: { category?: string }) => data).handler(async ({ data }) => {
  const category = categoryName(data.category);
  return loadCategorizedPage(category, () => getCachedRecentPosts({ category }));
});

export const Route = createFileRoute('/recent')({
  shouldReload: shouldReloadFeed,
  validateSearch: homeSearch,
  beforeLoad: validateHomeLocation,
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: ({ deps }) => fetchRecentSSR({ data: deps }),
  head: ({ match }) => homeCategoryHead('/recent', '최신 포스트 - velog', '새로 올라온 글을 만나보세요.', match.search.category)
    ?? siteHead('/recent', '최신 포스트 - velog', '벨로그에 새로 올라온 개발자들의 글을 만나보세요.'),
  component: RecentRoute,
});

function RecentRoute() {
  const { posts, categories } = Route.useLoaderData();
  const { category } = Route.useSearch();
  return (
    <div>
      <Header />
      <HomeFeedView mode="recent" category={category} categories={categories} initialPosts={posts} />
    </div>
  );
}
