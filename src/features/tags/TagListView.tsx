import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { getTags } from '@/lib/graphql/tags';
import type { Tag, TagSort } from '@/lib/graphql/types';
import styles from './TagsView.module.css';

export type TagListViewProps = {
  initialTags: Tag[];
  sort: TagSort;
};

const PAGE_LIMIT = 40;

export function TagListView({ initialTags, sort }: TagListViewProps) {
  const [tags, setTags] = useState<Tag[]>(initialTags);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialTags.length >= PAGE_LIMIT);

  useEffect(() => {
    setTags(initialTags);
    setHasMore(initialTags.length >= PAGE_LIMIT);
  }, [initialTags, sort]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const cursor = tags[tags.length - 1]?.id;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await getTags({ sort, cursor, limit: PAGE_LIMIT });
      setTags((prev) => [...prev, ...next]);
      setHasMore(next.length >= PAGE_LIMIT);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.main}>
      <h1 className="sr-only">벨로그 태그 목록</h1>
      <nav className={styles.tabs} aria-label="태그 정렬">
        <div className={styles.tabGroup}>
          <Link
            to="/tags"
            search={{ sort: 'trending' }}
            className={[styles.tab, sort === 'trending' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            인기순
          </Link>
          <Link
            to="/tags"
            search={{ sort: 'alphabetical' }}
            className={[styles.tab, sort === 'alphabetical' ? styles.tabActive : ''].filter(Boolean).join(' ')}
          >
            이름순
          </Link>
        </div>
      </nav>

      {tags.length === 0 ? (
        <div className={styles.empty}>표시할 태그가 없습니다.</div>
      ) : (
        <>
          <div className={styles.grid}>
            {tags.map((tag) => (
              <article key={tag.id} className={styles.card}>
                <div>
                  <Link
                    to="/tags/$tag"
                    params={{ tag: tag.name }}
                    className={styles.tagPill}
                  >
                    {tag.name}
                  </Link>
                  {tag.description && <p className={styles.cardDesc}>{tag.description}</p>}
                </div>
                <div className={styles.cardCount}>총 {tag.posts_count.toLocaleString()}개의 포스트</div>
              </article>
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
