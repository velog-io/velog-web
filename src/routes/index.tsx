import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { HomeFeedView } from '@/features/home/HomeFeedView';
import { getTrendingPostsWithCache } from '@/lib/api/cachedApi';

const fetchHomeTrendingSSR = createServerFn({ method: 'GET' }).handler(async () => {
  try {
    const posts = await getTrendingPostsWithCache({ timeframe: 'week', limit: 20, offset: 0 });
    return { posts };
  } catch {
    return { posts: [] };
  }
});

export const Route = createFileRoute('/')({
  loader: () => fetchHomeTrendingSSR(),
  head: () => ({
    meta: [
      { title: 'velog' },
      {
        name: 'description',
        content: '개발자들을 위한 블로그 서비스. 어디서 글 쓸지 고민하지 말고 벨로그에서 시작하세요.',
      },
      { property: 'og:title', content: 'velog' },
      { property: 'og:image', content: 'https://images.velog.io/velog.png' },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  const { posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <HomeFeedView mode="trending" timeframe="week" initialPosts={posts} />
    </div>
  );
}
