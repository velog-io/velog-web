import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { PostViewer } from '@/features/post/PostViewer';
import { buildPostHead } from '@/features/post/postMeta';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { renderMarkdown } from '@/lib/markdown';

const fetchDemoPostSSR = createServerFn({ method: 'GET' }).handler(async () => {
  const { html, headings } = await renderMarkdown(DEMO_POST.body);
  const siteUrl = getRequestUrl().origin;

  return {
    post: DEMO_POST,
    html,
    headings,
    siteUrl,
    renderedAt: new Date().toISOString(),
  };
});

export const Route = createFileRoute('/demo/post')({
  loader: () => fetchDemoPostSSR(),
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: DEMO_POST.title }] };
    }
    return buildPostHead(loaderData.post, loaderData.siteUrl);
  },
  component: DemoPostRoute,
});

function DemoPostRoute() {
  const { post, html, headings, renderedAt } = Route.useLoaderData();

  return (
    <div>
      <Header username={post.user.username} velogTitle={post.user.velog_config?.title} />
      <PostViewer post={post} html={html} headings={headings} renderedAt={renderedAt} />
    </div>
  );
}
