import type { Post } from '@/lib/graphql/types';
import { renderMarkdown } from '@/lib/markdown';

type Rendered = Awaited<ReturnType<typeof renderMarkdown>>;
type Entry = { body: string; nofollowLinks: boolean; rendered: Rendered; size: number };
type Article = Pick<Post, 'id' | 'body' | 'is_private' | 'is_temp' | 'user'>;

// Always fetch the post first. Only the pure Markdown result is shared, never
// the API response, viewer state, comments, or a complete personalized page.
export function createPostRenderer(render = renderMarkdown, budget = 8 * 1024 * 1024) {
  const entries = new Map<string, Entry>();
  let bytes = 0;

  function discard(id: string) {
    const entry = entries.get(id);
    if (entry) bytes -= entry.size;
    entries.delete(id);
  }

  return async (post: Article, viewerId: string | null | undefined): Promise<Rendered> => {
    const { id, body } = post;
    const nofollowLinks = post.user.is_trusted_writer === false;
    if (post.is_private !== false || post.is_temp !== false || viewerId === post.user.id) {
      discard(id);
      return render(body, { nofollowLinks });
    }
    if (viewerId === undefined) return render(body, { nofollowLinks });

    const cached = entries.get(id);
    if (cached?.body === body && cached.nofollowLinks === nofollowLinks) {
      entries.delete(id);
      entries.set(id, cached);
      return cached.rendered;
    }
    const rendered = await render(body, { nofollowLinks });
    const size = 2 * (body.length + rendered.html.length + JSON.stringify(rendered.headings).length);
    discard(id);
    if (size <= budget) {
      while (entries.size >= 128 || bytes + size > budget) discard(entries.keys().next().value!);
      entries.set(id, { body, nofollowLinks, rendered, size });
      bytes += size;
    }
    return rendered;
  };
}

export const renderPostBody = createPostRenderer();
