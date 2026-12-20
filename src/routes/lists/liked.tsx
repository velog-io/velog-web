import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { ReadingListView } from '@/features/lists/ReadingListView';
import { getReadingList } from '@/lib/graphql/post';

const fetchLikedSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const posts = await getReadingList({ type: 'LIKED', limit: 20 }, cookie);
    return { posts };
  } catch {
    return { posts: [] };
  }
});

export const Route = createFileRoute('/lists/liked')({
  loader: () => fetchLikedSSR(),
  head: () => noIndexHead('좋아한 포스트 - velog'),
  component: LikedListRoute,
});

function LikedListRoute() {
  const { posts } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <ReadingListView type="LIKED" initialPosts={posts} />
    </div>
  );
}
