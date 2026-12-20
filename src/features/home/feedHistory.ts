import type { PartialPost } from '@/lib/graphql/types';

type Mode = 'recent' | 'curated';

export function saveFeed(mode: Mode, posts: PartialPost[], scroll: number) {
  try {
    sessionStorage.setItem(`${mode}Posts`, JSON.stringify(posts));
    sessionStorage.setItem(`${mode}PostsScroll`, String(scroll));
  } catch {
    // Storage can be disabled or full. Navigation should still work.
  }
}

export function readFeed(mode: Mode) {
  const key = `${mode}Posts`;
  try {
    const raw = sessionStorage.getItem(key);
    const position = sessionStorage.getItem(key + 'Scroll');
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(key + 'Scroll');
    if (!raw || position === null) return null;
    const posts: PartialPost[] = JSON.parse(raw);
    const scroll = Number(position);
    if (!Number.isFinite(scroll) || !Array.isArray(posts) ||
        !posts.every(post => post?.id && post.user?.username && post.url_slug)) return null;
    return { posts, scroll };
  } catch {
    return null;
  }
}
