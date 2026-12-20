import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getReadingList } from '@/lib/graphql/post';
import type { PartialPost, ReadingListType } from '@/lib/graphql/types';
import styles from './ReadingListView.module.css';

export type ReadingListViewProps = {
  type: ReadingListType;
  initialPosts: PartialPost[];
};

const PAGE_LIMIT = 20;

export function ReadingListView({ type, initialPosts }: ReadingListViewProps) {
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_LIMIT);

  useEffect(() => {
    setPosts(initialPosts);
    setHasMore(initialPosts.length >= PAGE_LIMIT);
  }, [initialPosts, type]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const cursor = posts[posts.length - 1]?.id;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await getReadingList({ type, cursor, limit: PAGE_LIMIT });
      setPosts((prev) => [...prev, ...next]);
      setHasMore(next.length >= PAGE_LIMIT);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.main}>
      <nav className={styles.tabs} aria-label="읽기 목록">
        <Link
          to="/lists/liked"
          className={[styles.tab, type === 'LIKED' ? styles.tabActive : ''].filter(Boolean).join(' ')}
        >
          좋아한 포스트
        </Link>
        <Link
          to="/lists/read"
          className={[styles.tab, type === 'READ' ? styles.tabActive : ''].filter(Boolean).join(' ')}
        >
          최근 읽은 포스트
        </Link>
      </nav>

      {posts.length === 0 ? (
        <div className={styles.empty}>
          {type === 'LIKED'
            ? '좋아한 포스트가 없습니다.'
            : '최근 읽은 포스트가 없습니다.'}
        </div>
      ) : (
        <>
          <PostCardGrid posts={posts} />
          {hasMore && (
            <div className={styles.moreWrap}>
              <button
                type="button"
                className={styles.moreButton}
                disabled={loadingMore}
                onClick={handleLoadMore}
              >
                {loadingMore ? '불러오는 중...' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
