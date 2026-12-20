import { requestViewer } from '@/server/requestViewer';
import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { SavesView } from '@/features/saves/SavesView';
import { getPostList } from '@/lib/graphql/post';

const fetchSavesSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const user = await requestViewer(getRequest());
    if (!user) {
      return { posts: [], authenticated: false, username: null as string | null };
    }
    const posts = await getPostList(
      { username: user.username, temp_only: true, limit: 20 },
      cookie,
    );
    return { posts, authenticated: true, username: user.username };
  } catch {
    return { posts: [], authenticated: false, username: null as string | null };
  }
});

export const Route = createFileRoute('/saves')({
  loader: () => fetchSavesSSR(),
  head: () => noIndexHead('임시 글 목록 - velog'),
  component: SavesRoute,
});

function SavesRoute() {
  const { posts, authenticated, username } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <SavesView initialPosts={posts} authenticated={authenticated} username={username} />
    </div>
  );
}
