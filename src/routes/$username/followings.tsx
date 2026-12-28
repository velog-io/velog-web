import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { FollowListView } from '@/features/velog/FollowListView';
import { requireProfileUser } from '@/features/velog/requireProfileUser';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import styles from '@/features/velog/VelogProfile.module.css';
import { getFollowings, getVelogConfig } from '@/lib/graphql/v3';

const fetchFollowingsSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, users] = await Promise.all([
      requireProfileUser(username, cookie),
      getVelogConfig(username, cookie).catch(() => null),
      getFollowings({ username, limit: 30 }, cookie).catch(() => []),
    ]);
    return { username, userInfo, config, users };
  });

export const Route = createFileRoute('/$username/followings')({
  loader: ({ params }) =>
    fetchFollowingsSSR({ data: { usernameParam: params.username ?? '' } }),
  head: ({ loaderData }) => noIndexHead((loaderData?.username ?? 'velog') + ' 팔로잉 - velog'),
  component: FollowingsRoute,
});

function FollowingsRoute() {
  const { username, userInfo, config, users } = Route.useLoaderData();
  return (
    <div>
      <Header
        username={username}
        velogTitle={config?.title}
        isTrustedWriter={userInfo.is_trusted_writer}
      />
      <main className={styles.container}>
        <UserProfileHeader username={username} userInfo={userInfo} showTabs={false} />
        <FollowListView title="팔로잉" initialUsers={users} />
      </main>
    </div>
  );
}
