import { tagHead } from '@/lib/seo/pages';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Header } from '@/components/common/Header';
import { TagDetailView } from '@/features/tags/TagDetailView';
import { getPostList } from '@/lib/graphql/post';
import { getTagInfo } from '@/lib/graphql/tags';

const fetchTagDetailSSR = createServerFn({ method: 'GET' })
  .validator((data: { tag: string }) => data)
  .handler(async ({ data }) => {
    const tagName = data.tag;
    const [tagInfo, posts] = await Promise.all([
      getTagInfo(tagName).catch(() => null),
      getPostList({ tag: tagName, limit: 20 }),
    ]);
    return { tagName, tagInfo, posts };
  });

export const Route = createFileRoute('/tags/$tag')({
  loader: ({ params }) => fetchTagDetailSSR({ data: { tag: params.tag } }),
  head: ({ loaderData, params }) => tagHead(params.tag, loaderData?.tagInfo, loaderData?.posts),
  component: TagDetailRoute,
});

function TagDetailRoute() {
  const { tagName, tagInfo, posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <TagDetailView tagName={tagName} tagInfo={tagInfo} initialPosts={posts} />
    </div>
  );
}
