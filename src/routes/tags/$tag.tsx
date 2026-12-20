import { tagHead } from '@/lib/seo/pages';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { TagDetailView } from '@/features/tags/TagDetailView';
import { getCachedTagPosts } from '@/lib/api/cachedApi';
import { getTagInfo } from '@/lib/graphql/tags';

const fetchTagDetailSSR = createServerFn({ method: 'GET' })
  .validator((data: { tag: string }) => data)
  .handler(async ({ data }) => {
    const tagName = data.tag;
    const [tagInfo, page] = await Promise.all([
      getTagInfo(tagName).catch(() => null),
      getCachedTagPosts({ tag: tagName, limit: 20 }),
    ]);
    return { tagName, tagInfo, posts: page.posts, count: page.count, nextCursor: page.nextCursor };
  });

export const Route = createFileRoute('/tags/$tag')({
  loader: async ({ params }) => {
    const page = await fetchTagDetailSSR({ data: { tag: params.tag } });
    if (page.count === 0) throw notFound();
    return page;
  },
  head: ({ loaderData, params }) => tagHead(params.tag, loaderData?.tagInfo, loaderData?.posts),
  component: TagDetailRoute,
});

function TagDetailRoute() {
  const { tagName, tagInfo, posts, count, nextCursor } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <TagDetailView
        key={tagName}
        tagName={tagName}
        tagInfo={tagInfo}
        count={count}
        initialPosts={posts}
        nextCursor={nextCursor}
      />
    </div>
  );
}
