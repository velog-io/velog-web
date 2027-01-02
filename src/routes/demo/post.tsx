import { noIndexHead } from '@/lib/seo/geo';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { PostViewer } from '@/features/post/PostViewer';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { renderMarkdown } from '@/lib/markdown';
import { renderInitialComments } from '@/lib/markdown/renderCommentMarkdown';

const fetchDemoPostSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const { html, headings } = await renderMarkdown(DEMO_POST.body, {
    nofollowLinks: DEMO_POST.user.is_trusted_writer === false,
  });
  const siteUrl = getRequestUrl().origin;

  return {
    post: DEMO_POST,
    commentHtml: renderInitialComments(DEMO_POST.comments),
    html,
    headings,
    siteUrl,
    renderedAt: new Date().toISOString(),
  };
});

export const Route = createFileRoute('/demo/post')({
  loader: () => fetchDemoPostSSR(),
  head: ({ loaderData }) => noIndexHead(loaderData ? loaderData.post.title + ' - velog 데모' : 'velog 데모'),
  component: DemoPostRoute,
});

function DemoPostRoute() {
  const { post, html, headings, renderedAt, commentHtml } = Route.useLoaderData();

  return (
    <div>
      <Header
        username={post.user.username}
        velogTitle={post.user.velog_config?.title}
        isTrustedWriter={post.user.is_trusted_writer}
      />
      <PostViewer post={post} html={html} headings={headings} renderedAt={renderedAt} commentHtml={commentHtml} />
    </div>
  );
}
