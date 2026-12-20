import { useEffect, useState } from 'react';
import { FlatPostCard } from '@/components/common/FlatPostCard';
import { getPostList } from '@/lib/graphql/post';
import type { PartialPost, Tag } from '@/lib/graphql/types';
import styles from './TagsView.module.css';

export type TagDetailViewProps = {
  tagName: string;
  tagInfo: Tag | null;
  initialPosts: PartialPost[];
};

const PAGE_LIMIT = 20;

export function TagDetailView({ tagName, tagInfo, initialPosts }: TagDetailViewProps) {
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_LIMIT);

  useEffect(() => {
    setPosts(initialPosts);
    setHasMore(initialPosts.length >= PAGE_LIMIT);
  }, [initialPosts, tagName]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const cursor = posts[posts.length - 1]?.id;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await getPostList({ tag: tagName, cursor, limit: PAGE_LIMIT });
      setPosts((prev) => [...prev, ...next]);
      setHasMore(next.length >= PAGE_LIMIT);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const count = tagInfo?.posts_count ?? posts.length;

  return (
    <main className={styles.detailMain}>
      <header className={styles.detailHeader}>
        {tagInfo?.thumbnail && (
          <img src={tagInfo.thumbnail} alt={tagName} className={styles.detailThumb} />
        )}
        <h1 className={styles.detailTitle}># {tagInfo?.name || tagName}</h1>
        {tagInfo?.description && <p className={styles.detailDesc}>{tagInfo.description}</p>}
        <div className={styles.detailCount}>총 {count.toLocaleString()}개의 포스트</div>
      </header>

      {posts.length === 0 ? (
        <div className={styles.empty}>이 태그로 작성된 포스트가 없습니다.</div>
      ) : (
        <>
          <div>
            {posts.map((post, index) => (
              <FlatPostCard key={post.id} post={post} index={index} />
            ))}
          </div>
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
