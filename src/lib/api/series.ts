import type { SeriesDetail, SeriesPostPreview } from '../graphql/types';
import { apiFetch, apiNoContent } from './rest';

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
