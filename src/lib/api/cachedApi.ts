import { getApiCacheHost } from '@/lib/api/client';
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
  category?: string;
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
  if (input.category) url.searchParams.set('category', input.category);
  return url.toString();
}

async function cachedJson<T>(url: string, fetchImpl: CachedFetch, timeout = 5000): Promise<T> {
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeout),
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!response.ok) {
    const name = new URL(url).pathname.split('/').pop()?.replaceAll('-', ' ');
    throw new Error(`Failed to fetch ${name}: ${response.status}`);
  }
  return response.json();
}

let categoryCache: { names: string[]; expires: number } | undefined;
let categoryRequest: Promise<string[] | undefined> | undefined;

export function getCachedCategories(): Promise<string[] | undefined> {
  if (categoryCache && categoryCache.expires > Date.now()) return Promise.resolve(categoryCache.names);
  if (categoryRequest) return categoryRequest;
  categoryRequest = fetchCategoryNames().finally(() => { categoryRequest = undefined; });
  return categoryRequest;
}

async function fetchCategoryNames() {
  const url = new URL(`${getApiCacheHost()}/api/categories`);
  try {
    const data = await cachedJson<unknown>(url.href, fetch, 1500);
    if (!Array.isArray(data) || !data.length ||
        !data.every(name => typeof name === 'string' && name.trim() && name !== '전체' && name !== 'all')) {
      return categoryCache?.names;
    }
    // The previous category contract cannot safely serve v3 filters.
    if (data.includes('CS·알고리즘')) return categoryCache?.names;
    categoryCache = { names: data, expires: Date.now() + 600_000 };
    return data as string[];
  } catch {
    // Keep the last weekly ranking if refreshing it fails.
    return categoryCache?.names;
  }
}

async function fetchCachedRows(
  input: CachedTrendingQuery,
  fetchImpl: CachedFetch = fetch,
): Promise<PartialPost[]> {
  const json = await cachedJson<unknown>(cachedTrendingPostsUrl(input), fetchImpl);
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
      if (source === 'cache' || input.category) throw error;
    }
  }
  if (input.category) throw new Error('Categorized trending feed unavailable');
  const posts = await getTrendingPosts(input, cookieHeader);
  return { posts: uniquePosts(posts), count: posts.length, source: 'v3' as const };
}

export async function getTrendingPostsWithCache(input: CachedTrendingQuery, cookieHeader?: string) {
  return (await getTrendingPage(input, cookieHeader)).posts;
}

type CursorQuery = { cursor?: string | null; category?: string };

async function fetchPosts(path: string, { cursor, category }: CursorQuery, fetchImpl: CachedFetch) {
  const url = new URL(`${getApiCacheHost()}/api/${path}`);
  if (cursor) url.searchParams.set('cursor', cursor);
  if (category) url.searchParams.set('category', category);
  for (let attempt = 1; ; attempt++) {
    try {
      const rows = await cachedJson<CachedTrendingPost[]>(url.href, fetchImpl);
      const posts = rows.map(mapCachedTrendingPost);
      return { posts, cursor: posts.at(-1)?.id ?? null };
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 300 * attempt));
    }
  }
}

export function getCachedRecentPosts(input: CursorQuery = {}, fetchImpl: CachedFetch = fetch) {
  return fetchPosts('posts', input, fetchImpl);
}

export function getCachedCuratedPosts(input: CursorQuery = {}, fetchImpl: CachedFetch = fetch) {
  return fetchPosts('curated-posts', input, fetchImpl);
}

type TagPage = {
  tagName: string;
  tagNames: string[];
  posts: CachedTrendingPost[];
  count: number;
  nextCursor: string | null;
};

export async function getCachedTagPosts(
  { tag, limit = 20, cursor }: CursorQuery & { tag: string; limit?: number },
  fetchImpl: CachedFetch = fetch,
) {
  const url = new URL(`${getApiCacheHost()}/api/tag-posts`);
  url.searchParams.set('tag', tag);
  url.searchParams.set('limit', String(limit));
  if (cursor) url.searchParams.set('cursor', cursor);
  const page = await cachedJson<TagPage>(url.href, fetchImpl);
  if (!Number.isSafeInteger(page.count) || page.count < 0 ||
      (page.nextCursor !== null && typeof page.nextCursor !== 'string')) {
    throw new Error('Invalid cached tag posts response');
  }
  return { ...page, posts: page.posts.map(mapCachedTrendingPost) };
}

export type SponsoredFeed = {
  id: string;
  title: string;
  shortDescription: string;
  link: string;
  thumbnail: string | null;
  userThumbnail: string | null;
  displayName: string;
  startsAt: string;
  endsAt: string;
  isDisabled: boolean;
};

export async function getSponsoredFeeds(fetchImpl: CachedFetch = fetch): Promise<SponsoredFeed[]> {
  try {
    const feeds = await cachedJson<SponsoredFeed[]>(`${getApiCacheHost()}/api/sponsored-feeds`, fetchImpl, 1000);
    return feeds.filter(feed => feed?.id && typeof feed.title === 'string' &&
      typeof feed.link === 'string' && /^https?:\/\//i.test(feed.link) && URL.canParse(feed.link));
  } catch {
    return [];
  }
}
