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
  head: () => ({
    meta: [{ title: '트렌딩 작가 - velog' }],
  }),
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
