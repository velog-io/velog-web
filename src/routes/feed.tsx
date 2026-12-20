import { siteHead } from '@/lib/seo/geo';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { requestViewer } from '@/server/requestViewer';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getFeedPosts } from '@/lib/graphql/v3';

const fetchFeedSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const request = getRequest();
  setResponseHeader('Cache-Control', 'private, no-store');
  if (!(await requestViewer(request))) throw redirect({ to: '/', replace: true });
  const cookie = request.headers.get('cookie') ?? undefined;
  const posts = await getFeedPosts({ limit: 20, offset: 0 }, cookie);
  return { posts };
});

export const Route = createFileRoute('/feed')({
  loader: () => fetchFeedSSR(),
  head: () => siteHead('/feed', '피드 - velog', '팔로우하는 벨로그 작가들의 최신 글을 한곳에서 확인하세요.'),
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
