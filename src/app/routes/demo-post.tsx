import { Header } from '@/components/common/Header';
import { PostViewer } from '@/features/post/PostViewer';
import { buildPostMeta } from '@/features/post/postMeta';
import { DEMO_POST } from '@/lib/graphql/demoPost';
import { renderMarkdown } from '@/lib/markdown';
import type { Route } from './+types/demo-post';

export async function loader({ request }: Route.LoaderArgs) {
  const { html, headings } = await renderMarkdown(DEMO_POST.body);
  return {
    post: DEMO_POST,
    html,
    headings,
    siteUrl: new URL(request.url).origin,
    renderedAt: new Date().toISOString(),
  };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: DEMO_POST.title }];
  return buildPostMeta(data.post, data.siteUrl);
}

export default function DemoPostRoute({ loaderData }: Route.ComponentProps) {
  const { post, html, headings, renderedAt } = loaderData;

  return (
    <div>
      <Header username={post.user.username} velogTitle={post.user.velog_config?.title} />
      <PostViewer post={post} html={html} headings={headings} renderedAt={renderedAt} />
    </div>
  );
}
