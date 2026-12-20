import { requestViewer } from '@/server/requestViewer';
import { seriesHead } from '@/lib/seo/pages';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { SeriesDetailView } from '@/features/series/SeriesDetailView';
import { getSeriesDetail } from '@/lib/graphql/series';

const fetchSeriesSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string; urlSlug: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [series, currentUser] = await Promise.all([
      getSeriesDetail({ username, url_slug: data.urlSlug }, cookie),
      requestViewer(getRequest()).catch(() => null),
    ]);
    const isOwner = Boolean(currentUser && series && currentUser.id === series.user.id);
    return { username, series, isOwner };
  });

export const Route = createFileRoute('/$username/series/$urlSlug')({
  loader: async ({ params }) => {
    const result = await fetchSeriesSSR({
      data: {
        usernameParam: params.username ?? '',
        urlSlug: params.urlSlug ?? '',
      },
    });
    if (result.series === null) throw notFound();
    if (!result.series?.id) throw new Error('Invalid GraphQL series field');
    return result;
  },
  head: ({ loaderData, params }) =>
    loaderData?.series ? seriesHead(loaderData.series, params.urlSlug) : {},
  component: SeriesDetailRoute,
});

function SeriesDetailRoute() {
  const { username, series, isOwner } = Route.useLoaderData();
  return (
    <div>
      <Header username={username} />
      <SeriesDetailView username={username} initialSeries={series} isOwner={isOwner} />
    </div>
  );
}
