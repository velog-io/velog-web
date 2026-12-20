import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { FlatPostCard } from '@/components/common/FlatPostCard';
import type { PartialPost } from '@/lib/graphql/types';
import { getUserPosts, type UserTagsResult } from '@/lib/graphql/v3';
import styles from './VelogProfile.module.css';

export type VelogPostsViewProps = {
  username: string;
  selectedTag?: string;
  userTags: UserTagsResult;
  initialPosts: PartialPost[];
};

const PAGE_LIMIT = 20;

export function VelogPostsView({
  username,
  selectedTag,
  userTags,
  initialPosts,
}: VelogPostsViewProps) {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [query, setQuery] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialPosts.length >= PAGE_LIMIT);

  useEffect(() => {
    setPosts(initialPosts);
    setHasMore(initialPosts.length >= PAGE_LIMIT);
  }, [initialPosts, selectedTag, username]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    void navigate({
      to: '/search',
      search: { q: query.trim(), username },
    });
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const cursor = posts[posts.length - 1]?.id;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await getUserPosts({
        username,
        tag: selectedTag,
        cursor,
        limit: PAGE_LIMIT,
      });
      setPosts((prev) => [...prev, ...next]);
      setHasMore(next.length >= PAGE_LIMIT);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const atUsername = '@' + username;

  return (
    <div className={styles.postsWrap}>
      <aside className={styles.tagSidebar} aria-label="태그 목록">
        <h2 className={styles.tagSideTitle}>태그 목록</h2>
        <ul className={styles.tagSideList}>
          <li>
            <Link
              to="/$username/posts"
              params={{ username: atUsername }}
              search={{ tag: undefined }}
              className={[styles.tagSideItem, !selectedTag ? styles.tagSideItemActive : '']
                .filter(Boolean)
                .join(' ')}
            >
              <span>전체보기</span>
              <span>({userTags.posts_count})</span>
            </Link>
          </li>
          {userTags.tags.map((tag) => (
            <li key={tag.id}>
              <Link
                to="/$username/posts"
                params={{ username: atUsername }}
                search={{ tag: tag.name }}
                className={[styles.tagSideItem, selectedTag === tag.name ? styles.tagSideItemActive : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                <span>{tag.name}</span>
                <span>({tag.posts_count})</span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <form className={styles.searchBar} onSubmit={handleSearch}>
        <div className={styles.searchInputWrap}>
          <Search size={16} color="var(--text3)" />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="검색어를 입력하세요"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </form>

      {posts.length === 0 ? (
        <div className={styles.empty}>작성된 포스트가 없습니다.</div>
      ) : (
        <>
          <div>
            {posts.map((post, index) => (
              <FlatPostCard key={post.id} post={post} index={index} hideUser />
            ))}
          </div>
          {hasMore && (
            <div className={styles.moreWrap}>
              <button
                type="button"
                className={styles.moreButton}
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? '불러오는 중...' : '더 보기'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
