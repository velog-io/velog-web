import type { ParsedLocation } from '@tanstack/react-router';
import type { PostPage } from '@/components/common/postPager';
import type { ListMeasurements } from '@/components/common/VirtualPostList';

export type FeedKey = 'recent' | 'curated' | `recent:${string}` | `curated:${string}` | `trending:${string}` | `feed:${string}`;

export type SavedFeed = PostPage<string | number> & {
  scroll: number;
  measurements?: ListMeasurements;
};

type FeedEntry = { entry: string; listKey: FeedKey; page: SavedFeed };

// Keep SPA returns available even when storage is disabled or full.
const pending = new Map<string, FeedEntry>();

export function shouldReloadFeed({ location }: { location: Pick<ParsedLocation, 'state'> }) {
  const entry = location.state.__TSR_key;
  // Only skip the public first-page loader for the exact history entry we left.
  return entry && pending.has(entry) ? false : undefined;
}

export function saveFeed(entry: string, listKey: FeedKey, page: SavedFeed) {
  const saved = { entry, listKey, page };
  pending.set(entry, saved);
  if (pending.size > 8) pending.delete(pending.keys().next().value!);

  // Keep personalized feeds in memory only.
  if (listKey.startsWith('feed:')) return;
  try {
    sessionStorage.setItem('velog:home:' + listKey, JSON.stringify(saved));
  } catch {
    // A full document navigation may lose the snapshot.
  }
}

export function readFeed(entry: string, listKey: FeedKey): SavedFeed | null {
  const saved = pending.get(entry);
  const page = saved?.listKey === listKey ? saved.page : null;
  if (page) pending.delete(entry);
  if (listKey.startsWith('feed:')) return page;

  const key = 'velog:home:' + listKey;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return page;
    const stored: FeedEntry = JSON.parse(raw);
    if (stored.entry !== entry || stored.listKey !== listKey) return page;
    sessionStorage.removeItem(key);
    if (page) return page;
    const { posts, next, scroll, measurements } = stored.page;
    const cursor = /^(recent|curated)(:|$)/.test(listKey);
    if (!Number.isFinite(scroll) || !Array.isArray(posts) ||
        !posts.every(post => post?.id && post.user?.username && post.url_slug) ||
        (next !== null && (cursor ? typeof next !== 'string' : !Number.isSafeInteger(next)))) return null;
    if (Array.isArray(measurements?.rows) && measurements.rows.every(row => Number.isFinite(row?.size))) {
      return { posts, next, scroll, measurements };
    }
    return { posts, next, scroll };
  } catch {
    return page;
  }
}
