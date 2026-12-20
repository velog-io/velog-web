import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getRecentPosts } from '@/lib/graphql/v3';

const fetchRecentSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const posts = await getRecentPosts({ limit: 20 });
  return { posts };
});

export const Route = createFileRoute('/recent')({
  loader: () => fetchRecentSSR(),
  head: () => siteHead('/recent', '최신 포스트 - velog', '벨로그에 새로 올라온 개발자들의 글을 만나보세요.'),
  component: RecentRoute,
});

function RecentRoute() {
  const { posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="recent" initialPosts={posts} />
    </div>
  );
}
