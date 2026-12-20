import { useEffect, useState } from 'react';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getCachedTagPosts, uniquePosts } from '@/lib/api/cachedApi';
import type { PartialPost, Tag } from '@/lib/graphql/types';
import styles from './TagsView.module.css';

export type TagDetailViewProps = {
  tagName: string;
  tagInfo: Tag | null;
  count: number;
  nextCursor: string | null;
  initialPosts: PartialPost[];
};

const PAGE_LIMIT = 20;

export function TagDetailView({ tagName, tagInfo, count, nextCursor, initialPosts }: TagDetailViewProps) {
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState(nextCursor);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPosts(initialPosts);
    setCursor(nextCursor);
    setFailed(false);
  }, [initialPosts, nextCursor]);

  const handleLoadMore = async () => {
    if (loadingMore || !cursor) return;
    setLoadingMore(true);
    setFailed(false);
    try {
      const page = await getCachedTagPosts({ tag: tagName, cursor, limit: PAGE_LIMIT });
      setPosts(prev => uniquePosts([...prev, ...page.posts]));
      setCursor(page.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.detailMain}>
      <header className={styles.detailHeader}>
        {tagInfo?.thumbnail && (
          <img src={tagInfo.thumbnail} alt={tagName} className={styles.detailThumb} />
        )}
        <h1 className={styles.detailTitle}># {tagInfo?.name || tagName}</h1>
        {tagInfo?.description && <p className={styles.detailDesc}>{tagInfo.description}</p>}
        <div className={styles.detailCount}>총 {count.toLocaleString('ko-KR')}개의 포스트</div>
      </header>

      {posts.length === 0 ? (
        <div className={styles.empty}>이 태그로 작성된 포스트가 없습니다.</div>
      ) : (
        <>
          <PostCardGrid posts={posts} forHome />
          {cursor && (
            <div className={styles.moreWrap}>
              <button
                type="button"
                className={styles.moreButton}
                disabled={loadingMore}
                onClick={handleLoadMore}
              >
                {loadingMore ? '불러오는 중...' : failed ? '불러오기 실패 · 다시 시도' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
