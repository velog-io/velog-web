import type { PartialPost } from '../graphql/types';
import { apiFetch, apiNoContent } from './rest';

export function removePost(id: string): Promise<void> {
  return apiNoContent(`/api/posts/v3/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export type SearchSort = 'relevance' | 'likes' | 'latest' | 'oldest';

export type PostSearch = {
  keyword: string;
  username?: string;
  sort?: SearchSort;
  limit?: number;
  cursor?: string;
};

type SearchPost = Omit<PartialPost, 'title' | 'url_slug' | 'likes' | 'user'> & {
  title: string | null;
  url_slug: string | null;
  likes: number | null;
  user: {
    id: string;
    username: string;
    profile?: { id?: string; display_name?: string | null; thumbnail?: string | null } | null;
  };
};

type SearchResponse = { count: number; posts: SearchPost[]; next_cursor: string | null };

export async function searchPosts(
  { keyword, username, sort = 'relevance', limit = 20, cursor }: PostSearch,
  { cookieHeader, signal }: { cookieHeader?: string; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams({ keyword, sort, limit: String(limit) });
  if (username) params.set('username', username);
  if (cursor) params.set('cursor', cursor);
  const result = await apiFetch<SearchResponse>(`/api/posts/v3/search?${params}`, { cookieHeader, signal });
  if (!Array.isArray(result?.posts) || !Number.isInteger(result.count) ||
      (result.next_cursor !== null && typeof result.next_cursor !== 'string')) {
    throw new Error('Invalid search response');
  }
  const posts: PartialPost[] = result.posts.flatMap(post => {
    if (!post.url_slug) return [];
    const { user } = post;
    return [{
      ...post,
      title: post.title ?? '',
      url_slug: post.url_slug,
      likes: post.likes ?? 0,
      user: {
        ...user,
        profile: {
          id: user.profile?.id ?? user.id,
          display_name: user.profile?.display_name ?? user.username,
          thumbnail: user.profile?.thumbnail ?? null,
          short_bio: '',
          profile_links: {},
        },
      },
    }];
  });
  return { posts, total: result.count, next: result.next_cursor };
}
