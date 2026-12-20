import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getRecentPosts } from '@/lib/graphql/v3';

const fetchRecentSSR = createServerFn({ method: 'GET' }).handler(async () => {
  try {
    const posts = await getRecentPosts({ limit: 20 });
    return { posts };
  } catch {
    return { posts: [] };
  }
});

export const Route = createFileRoute('/recent')({
  loader: () => fetchRecentSSR(),
  head: () => ({
    meta: [{ title: '최신 포스트 - velog' }],
  }),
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
