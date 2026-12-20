import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { SearchView } from '@/features/search/SearchView';
import { searchPosts } from '@/lib/graphql/v3';

const fetchSearchSSR = createServerFn({ method: 'GET' })
  .validator((data: { q?: string; username?: string }) => data)
  .handler(async ({ data }) => {
    const q = (data.q ?? '').trim();
    if (!q) {
      return { q: '', username: data.username, count: 0, posts: [] };
    }
    try {
      const res = await searchPosts({ keyword: q, username: data.username, offset: 0, limit: 20 });
      return { q, username: data.username, count: res.count, posts: res.posts };
    } catch {
      return { q, username: data.username, count: 0, posts: [] };
    }
  });

export const Route = createFileRoute('/search')({
  validateSearch: (search: Record<string, unknown>): { q?: string; username?: string } => ({
    q: typeof search.q === 'string' && search.q.length > 0 ? search.q : undefined,
    username: typeof search.username === 'string' && search.username.length > 0 ? search.username : undefined,
  }),
  loaderDeps: ({ search }) => ({ q: search.q, username: search.username }),
  loader: ({ deps }) => fetchSearchSSR({ data: deps }),
  head: ({ loaderData }) =>
    noIndexHead(loaderData?.q ? '"' + loaderData.q + '" 검색 결과 - velog' : '검색 - velog'),
  component: SearchRoute,
});

function SearchRoute() {
  const { q, username, count, posts } = Route.useLoaderData();
  return (
    <div>
      <Header username={username} />
      <SearchView initialQuery={q} username={username} initialCount={count} initialPosts={posts} />
    </div>
  );
}
