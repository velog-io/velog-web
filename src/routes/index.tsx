import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getTrendingPage } from '@/lib/api/cachedApi';

const fetchHomeTrendingSSR = createServerFn({ method: 'GET' }).handler(async () => {
  return getTrendingPage({ timeframe: 'week', limit: 20, offset: 0 });
});

export const Route = createFileRoute('/')({
  loader: () => fetchHomeTrendingSSR(),
  head: () => siteHead(),
  component: HomeRoute,
});

function HomeRoute() {
  const { posts, source, count } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="trending" timeframe="week" initialPosts={posts} source={source} count={count} />
    </div>
  );
}
