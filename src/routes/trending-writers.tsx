import { siteHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { TrendingWritersView } from '@/features/home/TrendingWritersView';
import { getTrendingWriters } from '@/lib/graphql/v3';

const fetchTrendingWritersSSR = createServerFn({ method: 'GET' }).handler(async () => {
  try {
    const writers = await getTrendingWriters({ cursor: 0, limit: 20 });
    return { writers };
  } catch {
    return { writers: [] };
  }
});

export const Route = createFileRoute('/trending-writers')({
  loader: () => fetchTrendingWritersSSR(),
  head: () => siteHead('/trending-writers', '트렌딩 작가 - velog', '벨로그에서 주목받는 개발자와 인기 포스트를 만나보세요.'),
  component: TrendingWritersRoute,
});

function TrendingWritersRoute() {
  const { writers } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <TrendingWritersView initialWriters={writers} />
    </div>
  );
}
