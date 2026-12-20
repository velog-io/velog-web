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
  const user = post.user ?? {};
  const profile = user.profile ?? undefined;
  const userId = user.id ?? '';
  const username = user.username ?? '';
  const releasedAt = post.releasedAt ?? post.released_at ?? '';
  const updatedAt = post.updatedAt ?? post.updated_at ?? releasedAt;
  return {
    id: post.id ?? '',
    title: post.title ?? '',
    url_slug: post.urlSlug ?? post.url_slug ?? '',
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

export async function getCachedTrendingPosts(
  input: CachedTrendingQuery,
  fetchImpl: CachedFetch = fetch,
): Promise<PartialPost[]> {
  const response = await fetchImpl(cachedTrendingPostsUrl(input), {
    method: 'GET',
    headers: { Accept: 'application/json' },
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

export async function getTrendingPostsWithCache(
  input: CachedTrendingQuery,
  cookieHeader?: string,
): Promise<PartialPost[]> {
  try {
    const cached = await getCachedTrendingPosts(input);
    if (cached.length > 0) return cached;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'cached trending request failed';
    console.error(`[velog-web] cached trending posts unavailable, falling back to v3: ${message}`);
  }
  return getTrendingPosts(
    {
      timeframe: input.timeframe ?? 'week',
      limit: input.limit ?? 20,
      offset: input.offset ?? 0,
    },
    cookieHeader,
  );
}
