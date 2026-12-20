import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { shouldReloadFeed } from '@/features/home/feedHistory';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getCachedCuratedPosts } from '@/lib/api/cachedApi';

const fetchCuratedSSR = createServerFn({ method: 'GET' }).handler(async () => {
  return getCachedCuratedPosts();
});

export const Route = createFileRoute('/curated')({
  shouldReload: shouldReloadFeed,
  loader: () => fetchCuratedSSR(),
  head: () => siteHead('/curated', '추천 포스트 - velog', '벨로그에서 엄선한 추천 포스트들을 읽어보세요.'),
  component: CuratedRoute,
});

function CuratedRoute() {
  const { posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="curated" initialPosts={posts} />
    </div>
  );
}
