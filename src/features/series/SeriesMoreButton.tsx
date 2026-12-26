import { useEffect, useRef } from 'react';
import type { useUserSeries } from './useUserSeries';

type Props = {
  query: ReturnType<typeof useUserSeries>;
  className: string;
  loadOnScroll?: boolean;
};

export function SeriesMoreButton({ query, className, loadOnScroll }: Props) {
  const { isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!loadOnScroll || isFetchingNextPage || isFetchNextPageError) return;
    const onScroll = () => {
      if (button.current && button.current.getBoundingClientRect().top <= window.innerHeight + 400) {
        void fetchNextPage({ cancelRefetch: false });
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [loadOnScroll, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  return (
    <button
      ref={button}
      type="button"
      className={className}
      disabled={isFetchingNextPage}
      onClick={() => void fetchNextPage({ cancelRefetch: false })}
    >
      {isFetchingNextPage
        ? '시리즈를 불러오는 중입니다.'
        : isFetchNextPageError ? '불러오기 실패 · 다시 시도' : '더 보기'}
    </button>
  );
}
