import type { SearchSort } from '@/lib/api/posts';

export type SearchParams = { q?: string; username?: string; sort?: SearchSort };

export function searchSort(value: unknown): SearchSort {
  return value === 'likes' || value === 'latest' || value === 'oldest' ? value : 'relevance';
}

// TanStack Router parses numeric query strings as numbers.
function searchText(value: unknown) {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
}

export function searchParams(search: Record<string, unknown>): SearchParams {
  const sort = searchSort(search.sort);
  return {
    q: searchText(search.q),
    username: searchText(search.username),
    sort: sort === 'relevance' ? undefined : sort,
  };
}
