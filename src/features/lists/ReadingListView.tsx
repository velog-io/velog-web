import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE, cursorPage } from '@/components/common/postPager';
import { Link } from '@tanstack/react-router';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getReadingList } from '@/lib/graphql/post';
import type { PartialPost, ReadingListType } from '@/lib/graphql/types';
import styles from './ReadingListView.module.css';

export type ReadingListViewProps = {
  type: ReadingListType;
  initialPosts: PartialPost[];
};

export function ReadingListView({ type, initialPosts }: ReadingListViewProps) {
  const { posts, loading, pagination } = usePostPagination(type, cursorPage(initialPosts), async cursor =>
    cursorPage(await getReadingList({ type, cursor, limit: POST_PAGE_SIZE })),
  );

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
          <PostCardGrid posts={posts} loading={loading} />
          {pagination}
        </>
      )}
    </main>
  );
}
