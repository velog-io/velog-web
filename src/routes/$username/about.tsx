import { requestViewer } from '@/server/requestViewer';
import { profileHead } from '@/lib/seo/pages';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { requireProfileUser } from '@/features/velog/requireProfileUser';
import { UserProfileHeader } from '@/features/velog/UserProfileHeader';
import { VelogAboutView } from '@/features/velog/VelogAboutView';
import styles from '@/features/velog/VelogProfile.module.css';
import {
  getUserAbout,
  getVelogConfig,
} from '@/lib/graphql/v3';
import { renderMarkdown } from '@/lib/markdown';

const fetchUserAboutSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string }) => data)
  .handler(async ({ data }) => {
    const username = data.usernameParam.startsWith('@')
      ? data.usernameParam.slice(1)
      : data.usernameParam;
    const cookie = getRequestHeader('cookie') ?? undefined;
    const [userInfo, config, aboutData, currentUser] = await Promise.all([
      requireProfileUser(username, cookie),
      getVelogConfig(username, cookie).catch(() => null),
      getUserAbout(username, cookie).catch(() => null),
      requestViewer(getRequest()).catch(() => null),
    ]);
    const markdown = aboutData?.about ?? '';
    const { html } = markdown
      ? await renderMarkdown(markdown, { nofollowLinks: userInfo.is_trusted_writer === false })
      : { html: '' };
    const isOwner = Boolean(currentUser && currentUser.username === username);
    return { username, userInfo, config, markdown, html, isOwner };
  });

export const Route = createFileRoute('/$username/about')({
  loader: ({ params }) =>
    fetchUserAboutSSR({ data: { usernameParam: params.username ?? '' } }),
  head: ({ loaderData }) =>
    loaderData ? profileHead('about', loaderData) : {},
  component: UserAboutRoute,
});

function UserAboutRoute() {
  const { username, userInfo, config, markdown, html, isOwner } = Route.useLoaderData();
  return (
    <div>
      <Header
        username={username}
        velogTitle={config?.title}
        isTrustedWriter={userInfo.is_trusted_writer}
      />
      <main className={styles.container}>
        <UserProfileHeader username={username} userInfo={userInfo} activeTab="about" />
        <VelogAboutView
          initialMarkdown={markdown}
          initialHtml={html}
          isOwner={isOwner}
          nofollowLinks={userInfo.is_trusted_writer === false}
        />
      </main>
    </div>
  );
}
