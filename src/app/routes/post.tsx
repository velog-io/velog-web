import { Header } from '@/components/common/Header';
import { PostViewer } from '@/features/post/PostViewer';
import { buildPostMeta } from '@/features/post/postMeta';
import { getPostBySlug } from '@/lib/graphql/post';
import { renderMarkdown } from '@/lib/markdown';
import type { Route } from './+types/post';

export async function loader({ params, request }: Route.LoaderArgs) {
  const usernameParam = params.username ?? '';
  const urlSlug = params.urlSlug ?? '';

  if (!usernameParam.startsWith('@') || !urlSlug) {
    throw new Response('Not Found', { status: 404 });
  }

  const username = usernameParam.slice(1);
  const cookie = request.headers.get('cookie');
  const post = await getPostBySlug(username, urlSlug, cookie ?? undefined);

  if (!post) {
    throw new Response('Not Found', { status: 404 });
  }

  const { html, headings } = await renderMarkdown(post.body);
  const siteUrl = new URL(request.url).origin;

  return {
    post,
    html,
    headings,
    siteUrl,
    renderedAt: new Date().toISOString(),
  };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [];
  return buildPostMeta(data.post, data.siteUrl);
}

export default function PostRoute({ loaderData }: Route.ComponentProps) {
  const { post, html, headings, renderedAt } = loaderData;

  return (
    <div>
      <Header username={post.user.username} velogTitle={post.user.velog_config?.title} />
      <PostViewer post={post} html={html} headings={headings} renderedAt={renderedAt} />
    </div>
  );
}
