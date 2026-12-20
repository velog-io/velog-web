import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getFeedPosts } from '@/lib/graphql/v3';

const fetchFeedSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const posts = await getFeedPosts({ limit: 20, offset: 0 }, cookie);
    return { posts };
  } catch {
    return { posts: [] };
  }
});

export const Route = createFileRoute('/feed')({
  loader: () => fetchFeedSSR(),
  head: () => ({
    meta: [{ title: '피드 - velog' }],
  }),
  component: FeedRoute,
});

function FeedRoute() {
  const { posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="feed" initialPosts={posts} />
    </div>
  );
}
