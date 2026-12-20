import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { SettingView } from '@/features/setting/SettingView';
import { getV3CurrentUser, getVelogConfig } from '@/lib/graphql/v3';

const fetchSettingSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const cookie = getRequestHeader('cookie') ?? undefined;
  try {
    const user = await getV3CurrentUser(cookie);
    if (!user) return { user: null, velogTitle: '' };
    const config = await getVelogConfig(user.username, cookie).catch(() => null);
    return { user, velogTitle: config?.title ?? '' };
  } catch {
    return { user: null, velogTitle: '' };
  }
});

export const Route = createFileRoute('/setting')({
  loader: () => fetchSettingSSR(),
  head: () => noIndexHead('설정 - velog'),
  component: SettingRoute,
});

function SettingRoute() {
  const { user, velogTitle } = Route.useLoaderData();
  return (
    <div>
      <Header />
      <SettingView initialUser={user} initialVelogTitle={velogTitle} />
    </div>
  );
}
