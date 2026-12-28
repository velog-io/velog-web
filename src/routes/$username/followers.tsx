import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { FollowListView } from '@/features/velog/FollowListView';
import { requireProfileUser } from '@/features/velog/requireProfileUser';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import styles from '@/features/velog/VelogProfile.module.css';
import { getFollowers, getVelogConfig } from '@/lib/graphql/v3';

const fetchFollowersSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, users] = await Promise.all([
      requireProfileUser(username, cookie),
      getVelogConfig(username, cookie).catch(() => null),
      getFollowers({ username, limit: 30 }, cookie).catch(() => []),
    ]);
    return { username, userInfo, config, users };
  });

export const Route = createFileRoute('/$username/followers')({
  loader: ({ params }) =>
    fetchFollowersSSR({ data: { usernameParam: params.username ?? '' } }),
  head: ({ loaderData }) => noIndexHead((loaderData?.username ?? 'velog') + ' 팔로워 - velog'),
  component: FollowersRoute,
});

function FollowersRoute() {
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
        <FollowListView title="팔로워" initialUsers={users} />
      </main>
    </div>
  );
}
