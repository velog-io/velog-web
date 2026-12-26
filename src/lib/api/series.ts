import type { SeriesDetail, SeriesPostPreview } from '../graphql/types';
import { apiFetch, apiNoContent } from './rest';

const seriesPageSize = 20;

type UserSeries = {
  id: string;
  name: string | null;
  description: string | null;
  url_slug: string | null;
  thumbnail: string | null;
  created_at: string;
  updated_at: string;
  posts_count: number;
};

export type NamedSeries = UserSeries & { name: string };
export type SeriesPage = { items: NamedSeries[]; next: string | null };

export function uniqueSeries<T extends { id: string }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function hasSeriesSlug(series: NamedSeries): series is NamedSeries & { url_slug: string } {
  return Boolean(series.url_slug);
}

export async function getUserSeriesPage(
  username: string,
  { cursor, cookieHeader, signal }: { cursor?: string | null; cookieHeader?: string; signal?: AbortSignal } = {},
): Promise<SeriesPage> {
  const params = new URLSearchParams({ username, limit: String(seriesPageSize) });
  if (cursor) params.set('cursor', cursor);
  const timeout = AbortSignal.timeout(8000);
  const rows = await apiFetch<UserSeries[]>(`/api/series/v3?${params}`, {
    cookieHeader,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!Array.isArray(rows)) throw new Error('시리즈 목록을 불러오지 못했습니다.');

  // Even a row without a display name or slug can be the next cursor.
  const next = rows.length === seriesPageSize ? rows.at(-1)?.id : null;
  return {
    items: rows.filter((row): row is NamedSeries => Boolean(row?.id && row.name)),
    next: next && next !== cursor ? next : null,
  };
}

export async function editSeries(series: SeriesDetail, name: string, posts: SeriesPostPreview[]): Promise<SeriesDetail> {
  // The order consists of series membership IDs, including any unavailable posts.
  const updated = await apiFetch<Omit<SeriesDetail, 'user'>>(`/api/series/v3/${encodeURIComponent(series.id)}`, {
    method: 'PATCH',
    body: { name, series_order: posts.map(item => item.id) },
  });
  if (updated?.id !== series.id || !Array.isArray(updated.series_posts)) {
    throw new Error('Invalid series update');
  }
  return { ...updated, user: series.user };
}

export function removeSeries(id: string): Promise<void> {
  return apiNoContent(`/api/series/v3/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
