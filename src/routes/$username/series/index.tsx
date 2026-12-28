import { optimizeImage } from '@/lib/optimizeImage';
import { profileHead } from '@/lib/seo/pages';
import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { requireProfileUser } from '@/features/velog/requireProfileUser';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import styles from '@/features/velog/VelogProfile.module.css';
import { SeriesMoreButton } from '@/features/series/SeriesMoreButton';
import { getUserSeriesPage, hasSeriesSlug, uniqueSeries, type SeriesPage } from '@/lib/api/series';
import { useUserSeries } from '@/features/series/useUserSeries';
import { getVelogConfig } from '@/lib/graphql/v3';
import { DisplayDate } from '@/components/common/DisplayDate';

const fetchUserSeriesSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, seriesPage] = await Promise.all([
      requireProfileUser(username, cookie),
      getVelogConfig(username, cookie).catch(() => null),
      getUserSeriesPage(username, { cookieHeader: cookie }).catch(() => undefined),
    ]);
    return { username, userInfo, config, seriesPage };
  });

export const Route = createFileRoute('/$username/series/')({
  loader: ({ params }) =>
    fetchUserSeriesSSR({ data: { usernameParam: params.username ?? '' } }),
  head: ({ loaderData }) =>
    loaderData ? profileHead('series', loaderData) : {},
  component: UserSeriesRoute,
});

function UserSeriesRoute() {
  const { username, userInfo, config, seriesPage } = Route.useLoaderData();
  return (
    <div>
      <Header
        username={username}
        velogTitle={config?.title}
        isTrustedWriter={userInfo.is_trusted_writer}
      />
      <main className={styles.container}>
        <UserProfileHeader username={username} userInfo={userInfo} activeTab="series" />
        {!seriesPage ? (
          <div className={styles.empty} role="alert">
            시리즈 목록을 불러오지 못했습니다.{' '}
            <button type="button" className={styles.moreButton} onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </div>
        ) : (
          <SeriesList username={username} firstPage={seriesPage} />
        )}
      </main>
    </div>
  );
}

function SeriesList({ username, firstPage }: { username: string; firstPage: SeriesPage }) {
  const query = useUserSeries(username, { firstPage });
  const pages = query.data?.pages ?? [firstPage];
  const seriesList = uniqueSeries(pages.flatMap(page => page.items.filter(hasSeriesSlug)));
  if (!seriesList.length && !query.hasNextPage) {
    return <div className={styles.empty}>시리즈가 없습니다.</div>;
  }

  return (
    <>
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
      {query.hasNextPage && (
        <div className={styles.empty} role="status">
          <SeriesMoreButton query={query} className={styles.moreButton} loadOnScroll />
        </div>
      )}
    </>
  );
}
