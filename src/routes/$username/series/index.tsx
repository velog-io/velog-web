import { optimizeImage } from '@/lib/optimizeImage';
import { profileHead } from '@/lib/seo/pages';
import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import styles from '@/features/velog/VelogProfile.module.css';
import { getUserFollowInfo, getUserSeriesListV3, getVelogConfig } from '@/lib/graphql/v3';
import { DisplayDate } from '@/components/common/DisplayDate';

const fetchUserSeriesSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, seriesList] = await Promise.all([
      getUserFollowInfo(username, cookie).catch(() => null),
      getVelogConfig(username, cookie).catch(() => null),
      getUserSeriesListV3(username, cookie).catch(() => undefined),
    ]);
    return { username, userInfo, config, seriesList };
  });

export const Route = createFileRoute('/$username/series/')({
  loader: ({ params }) =>
    fetchUserSeriesSSR({ data: { usernameParam: params.username ?? '' } }),
  head: ({ loaderData, params }) =>
    profileHead('series', loaderData ?? { username: params.username.replace(/^@/, '') }),
  component: UserSeriesRoute,
});

function UserSeriesRoute() {
  const { username, userInfo, config, seriesList } = Route.useLoaderData();
  return (
    <div>
      <Header username={username} velogTitle={config?.title} />
      <main className={styles.container}>
        <UserProfileHeader username={username} userInfo={userInfo} activeTab="series" />
        {!seriesList ? (
          <div className={styles.empty} role="alert">
            시리즈 목록을 불러오지 못했습니다.{' '}
            <button type="button" className={styles.moreButton} onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </div>
        ) : seriesList.length === 0 ? (
          <div className={styles.empty}>시리즈가 없습니다.</div>
        ) : (
          <div className={styles.seriesGrid}>
            {seriesList.map((series) => (
              <Link
                key={series.id}
                to="/$username/series/$urlSlug"
                params={{ username: '@' + username, urlSlug: series.url_slug }}
                className={styles.seriesCard}
              >
                {series.thumbnail ? (
                  <img src={optimizeImage(series.thumbnail)} alt={series.name} className={styles.seriesThumb} />
                ) : (
                  <div className={styles.seriesThumb} />
                )}
                <h2 className={styles.seriesTitle}>{series.name}</h2>
                <div className={styles.seriesMeta}>
                  {series.posts_count}개의 포스트 · 마지막 업데이트 <DisplayDate value={series.updated_at} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
