import type { PartialPost } from '@/lib/graphql/types';

export const POST_PAGE_SIZE = 20;

export type PostPage<Key> = {
  posts: PartialPost[];
  next: Key | null;
  total?: number;
  // Search may filter every hit on a page after checking visibility.
  continueOnEmpty?: boolean;
};

export function cursorPage(posts: PartialPost[]): PostPage<string> {
  return { posts, next: posts.length >= POST_PAGE_SIZE ? posts.at(-1)!.id : null };
}

export function offsetPage(
  posts: PartialPost[],
  offset: number,
  received = posts.length,
  total?: number,
): PostPage<number> {
  // Offsets count raw API rows, including duplicates and filtered sponsors.
  const end = offset + received;
  const more = total === undefined ? received >= POST_PAGE_SIZE : end < total;
  return { posts, next: received && more ? end : null, total };
}

type Snapshot<Key> = PostPage<Key> & { status: 'idle' | 'loading' | 'error' };

export function createPostPager<Key extends string | number>(initial: PostPage<Key>) {
  const seen = new Set<string>();
  const unique = (posts: PartialPost[]) => posts.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  let state: Snapshot<Key> = { ...initial, posts: unique(initial.posts), status: 'idle' };
  const listeners = new Set<() => void>();
  function update(patch: Partial<Snapshot<Key>>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    async load(fetchPage: (key: Key) => Promise<PostPage<Key>>) {
      const key = state.next;
      if (key === null || state.status === 'loading') return;
      update({ status: 'loading' });
      try {
        const page = await fetchPage(key);
        const added = unique(page.posts);
        update({
          posts: state.posts.concat(added),
          next: (added.length || page.continueOnEmpty) && page.next !== key ? page.next : null,
          total: page.total ?? state.total,
          status: 'idle',
        });
      } catch {
        update({ status: 'error' });
      }
    },
    remove(id: string) {
      const posts = state.posts.filter(post => post.id !== id);
      const next = state.next === id ? posts.at(-1)?.id ?? null : state.next;
      update({ posts, next: next as Key | null });
    },
  };
}
