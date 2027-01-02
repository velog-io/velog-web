import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeader, setResponseHeader } from '@tanstack/react-start/server';
import { Header } from '@/components/common/Header';
import { PostViewer } from '@/features/post/PostViewer';
import { buildPostHead } from '@/features/post/postMeta';
import { getPostBySlug } from '@/lib/graphql/post';
import { renderInitialComments } from '@/lib/markdown/renderCommentMarkdown';
import { renderPostBody } from '@/server/postBody';
import { viewerForPublicCache } from '@/server/requestViewer';

const fetchPostSSR = createServerFn({ method: 'GET' })
  .validator((data: { usernameParam: string; urlSlug: string }) => data)
  .handler(async ({ data }) => {
    const { usernameParam, urlSlug } = data;
    if (!usernameParam.startsWith('@') || !urlSlug) {
      return null;
    }

    const username = usernameParam.slice(1);
    const cookie = getRequestHeader('cookie');
    const post = await getPostBySlug(username, urlSlug, cookie ?? undefined);

    if (!post) {
      return null;
    }

    if (post.is_private || post.is_temp) {
      setResponseHeader('Cache-Control', 'private, no-store');
    }

    const viewer = await viewerForPublicCache(getRequest());
    const { html, headings } = await renderPostBody(post, viewer === null ? null : viewer?.id);

    return {
      post,
      commentHtml: renderInitialComments(post.comments),
      html,
      headings,
      renderedAt: new Date().toISOString(),
    };
  });

export const Route = createFileRoute('/$username/$urlSlug')({
  loader: async ({ params }) => {
    const result = await fetchPostSSR({
      data: {
        usernameParam: params.username ?? '',
        urlSlug: params.urlSlug ?? '',
      },
    });
    if (!result) {
      throw notFound();
    }
    return result;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    return buildPostHead(loaderData.post);
  },
  component: PostRoute,
});

function PostRoute() {
  const { post, html, headings, renderedAt, commentHtml } = Route.useLoaderData();

  return (
    <div>
      <Header
        username={post.user.username}
        velogTitle={post.user.velog_config?.title}
        isTrustedWriter={post.user.is_trusted_writer}
      />
      <PostViewer enableAds post={post} html={html} headings={headings} renderedAt={renderedAt} commentHtml={commentHtml} />
    </div>
  );
}
