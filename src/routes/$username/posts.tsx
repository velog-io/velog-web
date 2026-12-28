import { profileHead } from '@/lib/seo/pages';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { requireProfileUser } from '@/features/velog/requireProfileUser';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import { VelogPostsView } from '@/features/velog/VelogPostsView';
import styles from '@/features/velog/VelogProfile.module.css';
import {
  getUserPosts,
  getUserTags,
  getVelogConfig,
} from '@/lib/graphql/v3';

const fetchUserPostsSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string; tag?: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, userTags, posts] = await Promise.all([
      requireProfileUser(username, cookie),
      getVelogConfig(username, cookie).catch(() => null),
      getUserTags(username, cookie).catch(() => ({ tags: [], posts_count: 0 })),
      getUserPosts({ username, tag: data.tag, limit: 20 }, cookie).catch(() => []),
    ]);
    return { username, tag: data.tag, userInfo, config, userTags, posts };
  });

export const Route = createFileRoute('/$username/posts')({
  validateSearch: (search: Record<string, unknown>): { tag?: string } => ({
    tag: typeof search.tag === 'string' && search.tag.length > 0 ? search.tag : undefined,
  }),
  loaderDeps: ({ search }) => ({ tag: search.tag }),
  loader: ({ params, deps }) =>
    fetchUserPostsSSR({ data: { usernameParam: params.username ?? '', tag: deps.tag } }),
  head: ({ loaderData }) =>
    loaderData ? profileHead('posts', loaderData) : {},
  component: UserPostsRoute,
});

function UserPostsRoute() {
  const { username, tag, userInfo, config, userTags, posts } = Route.useLoaderData();
  return (
    <div>
      <Header
        username={username}
        velogTitle={config?.title}
        isTrustedWriter={userInfo.is_trusted_writer}
      />
      <main className={styles.container}>
        <UserProfileHeader username={username} userInfo={userInfo} activeTab="posts" />
        <VelogPostsView
          username={username}
          selectedTag={tag}
          userTags={userTags}
          initialPosts={posts}
        />
      </main>
    </div>
  );
}
