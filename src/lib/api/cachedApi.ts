import { getApiCacheHost } from '@/lib/graphql/client';
import type { PartialPost } from '@/lib/graphql/types';
import { getTrendingPosts, type TrendingTimeframe } from '@/lib/graphql/v3';

export type CachedTrendingTimeframe = TrendingTimeframe;

type CachedProfile = {
  id?: string;
  display_name?: string | null;
  displayName?: string | null;
  thumbnail?: string | null;
  short_bio?: string | null;
  profile_links?: PartialPost['user']['profile']['profile_links'] | null;
};

export type CachedTrendingUser = {
  id?: string;
  username?: string;
  displayName?: string | null;
  thumbnail?: string | null;
  profile?: CachedProfile | null;
};

export type CachedTrendingPost = {
  id?: string;
  title?: string;
  urlSlug?: string | null;
  url_slug?: string | null;
  shortDescription?: string | null;
  short_description?: string | null;
  thumbnail?: string | null;
  releasedAt?: string | null;
  updatedAt?: string | null;
  released_at?: string | null;
  updated_at?: string | null;
  likes?: number | null;
  comments?: number | null;
  commentsCount?: number | null;
  comments_count?: number | null;
  tags?: string[] | null;
  user?: CachedTrendingUser | null;
};

export type CachedTrendingQuery = {
  timeframe?: CachedTrendingTimeframe;
  limit?: number;
  offset?: number;
};

export type CachedFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function commentCount(post: CachedTrendingPost): number {
  if (typeof post.comments === 'number') return post.comments;
  if (typeof post.commentsCount === 'number') return post.commentsCount;
  if (typeof post.comments_count === 'number') return post.comments_count;
  return 0;
}

export function mapCachedTrendingPost(post: CachedTrendingPost): PartialPost {
  const slug = post?.urlSlug ?? post?.url_slug;
  const username = post?.user?.username;
  if (typeof post?.id !== 'string' || !post.id.trim() ||
      typeof slug !== 'string' || !slug.trim() ||
      typeof username !== 'string' || !username.trim()) {
    throw new Error('Invalid cached trending post');
  }
  const user = post.user!;
  const profile = user.profile ?? undefined;
  const userId = user.id ?? '';
  const releasedAt = post.releasedAt ?? post.released_at ?? '';
  const updatedAt = post.updatedAt ?? post.updated_at ?? releasedAt;
  return {
    id: post.id,
    title: post.title ?? '',
    url_slug: slug,
    short_description: post.shortDescription ?? post.short_description ?? '',
    thumbnail: post.thumbnail ?? null,
    released_at: releasedAt,
    updated_at: updatedAt,
    is_private: false,
    likes: post.likes ?? 0,
    comments_count: commentCount(post),
    tags: post.tags ?? [],
    user: {
      id: userId,
      username,
      is_followed: false,
      profile: {
        id: profile?.id ?? userId,
        display_name: profile?.display_name ?? profile?.displayName ?? user.displayName ?? username,
        thumbnail: profile?.thumbnail ?? user.thumbnail ?? null,
        short_bio: profile?.short_bio ?? '',
        profile_links: profile?.profile_links ?? {},
      },
      velog_config: null,
    },
  };
}

export function cachedTrendingPostsUrl(
  input: CachedTrendingQuery,
  host = getApiCacheHost(),
): string {
  const url = new URL(`${host.replace(/\/$/, '')}/api/trending-posts`);
  url.searchParams.set('timeframe', input.timeframe ?? 'week');
  url.searchParams.set('limit', String(input.limit ?? 20));
  url.searchParams.set('offset', String(input.offset ?? 0));
  return url.toString();
}

async function fetchCachedRows(
  input: CachedTrendingQuery,
  fetchImpl: CachedFetch = fetch,
): Promise<PartialPost[]> {
  const response = await fetchImpl(cachedTrendingPostsUrl(input), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch trending posts: ${response.status}`);
  }
  const json = (await response.json()) as unknown;
  if (!Array.isArray(json)) {
    throw new Error('Cached trending posts response was not an array');
  }
  return json.map((item) => mapCachedTrendingPost(item as CachedTrendingPost));
}

export async function getCachedTrendingPosts(input: CachedTrendingQuery, fetchImpl: CachedFetch = fetch) {
  return uniquePosts(await fetchCachedRows(input, fetchImpl));
}

export function uniquePosts(posts: PartialPost[]) {
  const seen = new Set<string>();
  return posts.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export type TrendingSource = 'cache' | 'v3';

export async function getTrendingPage(
  input: CachedTrendingQuery,
  cookieHeader?: string,
  source?: TrendingSource,
) {
  if (source !== 'v3') {
    try {
      const posts = await fetchCachedRows(input);
      return { posts: uniquePosts(posts), count: posts.length, source: 'cache' as const };
    } catch (error) {
      // Once paginating, retry the same ranking instead of mixing offsets.
      if (source === 'cache') throw error;
    }
  }
  const posts = await getTrendingPosts(input, cookieHeader);
  return { posts: uniquePosts(posts), count: posts.length, source: 'v3' as const };
}

export async function getTrendingPostsWithCache(input: CachedTrendingQuery, cookieHeader?: string) {
  return (await getTrendingPage(input, cookieHeader)).posts;
}
