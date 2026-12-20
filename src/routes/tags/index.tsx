import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { TagListView } from '@/features/tags/TagListView';
import { getTags } from '@/lib/graphql/tags';
import type { TagSort } from '@/lib/graphql/types';

const fetchTagsSSR = createServerFn({ method: 'GET' })
  .validator((data: { sort: TagSort }) => data)
  .handler(async ({ data }) => {
    try {
      const tags = await getTags({ sort: data.sort, limit: 40 });
      return { tags, sort: data.sort };
    } catch {
      return { tags: [], sort: data.sort };
    }
  });

export const Route = createFileRoute('/tags/')({
  validateSearch: (search: Record<string, unknown>): { sort?: TagSort } => ({
    sort: search.sort === 'alphabetical' ? 'alphabetical' : search.sort === 'trending' ? 'trending' : undefined,
  }),
  loaderDeps: ({ search }) => ({ sort: (search.sort ?? 'trending') as TagSort }),
  loader: ({ deps }) => fetchTagsSSR({ data: { sort: deps.sort } }),
  head: () => ({
    meta: [
      { title: '태그 - velog' },
      { name: 'description', content: '벨로그에서 인기 있는 태그와 다양한 주제의 개발 글을 탐색하세요.' },
    ],
  }),
  component: TagsRoute,
});

function TagsRoute() {
  const { tags, sort } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <TagListView initialTags={tags} sort={sort} />
    </div>
  );
}
