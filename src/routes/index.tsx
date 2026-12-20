import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getInitialTrendingPage } from '@/features/home/sponsorship';

const fetchHomeTrendingSSR = createServerFn({ method: 'GET' }).handler(async () => {
  return getInitialTrendingPage('week');
});

export const Route = createFileRoute('/')({
  shouldReload: shouldReloadFeed,
  loader: () => fetchHomeTrendingSSR(),
  head: () => siteHead(),
  component: HomeRoute,
});

function HomeRoute() {
  const { posts, source, count, sponsorship } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="trending" timeframe="week" initialPosts={posts} source={source} count={count} sponsorship={sponsorship} />
    </div>
  );
}
