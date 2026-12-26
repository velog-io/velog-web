import { skipToken, useInfiniteQuery } from '@tanstack/react-query';
import { getUserSeriesPage, type SeriesPage } from '@/lib/api/series';

export function useUserSeries(
  username: string | undefined,
  { enabled = false, firstPage }: { enabled?: boolean; firstPage?: SeriesPage },
) {
  return useInfiniteQuery({
    queryKey: ['userSeries', username, firstPage ? 'profile' : 'write'],
    queryFn: username
      ? ({ pageParam, signal }) => getUserSeriesPage(username, { cursor: pageParam, signal })
      : skipToken,
    initialPageParam: null as string | null,
    initialData: firstPage ? { pages: [firstPage], pageParams: [null] } : undefined,
    getNextPageParam: page => page.next,
    enabled: Boolean(username && enabled),
    // Reopening the picker must not refetch all previously loaded pages.
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}
