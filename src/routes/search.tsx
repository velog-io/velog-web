import { createFileRoute } from '@tanstack/react-router';
import { createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { SearchView } from '@/features/search/SearchView';
import { searchParams } from '@/features/search/search';
import { searchPosts, type PostSearch } from '@/lib/api/posts';
import { noIndexHead } from '@/lib/seo/geo';
import { requestViewer } from '@/server/requestViewer';

const fetchSearchSSR = createServerOnlyFn(async (input: PostSearch) => {
  const request = getRequest();
  const [page, viewer] = await Promise.all([
    searchPosts(input, {
      cookieHeader: request.headers.get('cookie') ?? undefined,
      signal: request.signal,
    }).catch(() => {
      setResponseHeader('Cache-Control', 'no-store');
      return null;
    }),
    requestViewer(request).catch(() => undefined),
  ]);
  return { page, viewerId: viewer?.id };
});

export const Route = createFileRoute('/search')({
  validateSearch: searchParams,
  loaderDeps: ({ search }) => ({ q: search.q, username: search.username, sort: search.sort }),
  loader: async ({ deps: { q, username, sort } }) => ({
    q,
    initial: import.meta.env.SSR && q ? await fetchSearchSSR({ keyword: q, username, sort }) : undefined,
  }),
  head: ({ loaderData }) =>
    noIndexHead(loaderData?.q ? '"' + loaderData.q + '" 검색 결과 - velog' : '검색 - velog'),
  component: SearchRoute,
});

function SearchRoute() {
  const search = Route.useSearch();
  const { initial } = Route.useLoaderData();
  return (
    <div>
      <Header username={search.username} />
      <SearchView {...search} initial={initial} />
    </div>
  );
}
