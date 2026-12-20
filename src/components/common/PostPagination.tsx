import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPostPager, type PostPage } from './postPager';
import styles from './PostPagination.module.css';

export function usePostPagination<Key extends string | number>(
  listKey: string,
  { posts, next, total }: PostPage<Key>,
  fetchPage: (key: Key) => Promise<PostPage<Key>>,
) {
  // A late response can only update the pager for its own filters and SSR data.
  const pager = useMemo(() => createPostPager({ posts, next, total }), [listKey, posts, next, total]);
  const state = useSyncExternalStore(pager.subscribe, pager.getSnapshot, pager.getSnapshot);
  return {
    posts: state.posts,
    next: state.next,
    total: state.total,
    loading: state.next !== null && state.status === 'loading',
    remove: pager.remove,
    pagination: state.next !== null && (
      <PostPagination status={state.status} load={() => pager.load(fetchPage)} />
    ),
  };
}

function PostPagination({ status, load }: { status: 'idle' | 'loading' | 'error'; load: () => void }) {
  const marker = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (status !== 'idle' || !marker.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setManual(true);
      return;
    }
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (active && entries.some(entry => entry.isIntersecting)) {
        active = false;
        observer.disconnect();
        load();
      }
    }, { rootMargin: '0px 0px 800px' });
    observer.observe(marker.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [load, status]);

  return (
    <div ref={marker} className={styles.marker} role="status">
      {status === 'loading' ? (
        <span className="sr-only">다음 포스트를 불러오는 중입니다.</span>
      ) : status === 'error' || manual ? (
        <button type="button" onClick={load}>
          {status === 'error' ? '불러오기 실패 · 다시 시도' : '다음 포스트 불러오기'}
        </button>
      ) : null}
    </div>
  );
}
