import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { FlatPostCard } from '@/components/common/FlatPostCard';
import type { PartialPost } from '@/lib/graphql/types';
import { searchPosts } from '@/lib/graphql/v3';
import styles from './SearchView.module.css';

export type SearchViewProps = {
  initialQuery: string;
  username?: string;
  initialCount: number;
  initialPosts: PartialPost[];
};

const PAGE_LIMIT = 20;

export function SearchView({
  initialQuery,
  username,
  initialCount,
  initialPosts,
}: SearchViewProps) {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState(initialQuery);
  const [posts, setPosts] = useState<PartialPost[]>(initialPosts);
  const [count, setCount] = useState(initialCount);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setKeyword(initialQuery);
    setPosts(initialPosts);
    setCount(initialCount);
  }, [initialQuery, initialPosts, initialCount]);

  useEffect(() => {
    const trimmed = keyword.trim();
    if (trimmed === initialQuery.trim()) return;
    const timer = setTimeout(() => {
      void navigate({
        to: '/search',
        search: {
          q: trimmed || undefined,
          username: username || undefined,
        },
        replace: true,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword, initialQuery, username, navigate]);

  const hasMore = posts.length < count;

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !initialQuery.trim()) return;
    setLoadingMore(true);
    try {
      const next = await searchPosts({
        keyword: initialQuery.trim(),
        username,
        offset: posts.length,
        limit: PAGE_LIMIT,
      });
      setPosts((prev) => [...prev, ...next.posts]);
      setCount(next.count);
    } catch {
      // ignore
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className={styles.main}>
      <div className={styles.inputBox}>
        <Search size={24} color="var(--text3)" />
        <input
          type="text"
          className={styles.input}
          placeholder={username ? username + '님의 포스트 검색' : '검색어를 입력하세요'}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          autoFocus
        />
      </div>

      {initialQuery.trim() ? (
        <>
          <p className={styles.count}>
            총 <b>{count.toLocaleString()}개</b>의 포스트를 찾았습니다.
          </p>
          {posts.length === 0 ? (
            <div className={styles.empty}>검색 결과가 없습니다.</div>
          ) : (
            <>
              <div>
                {posts.map((post, index) => (
                  <FlatPostCard key={post.id} post={post} index={index} hideUser={Boolean(username)} />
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
        </>
      ) : (
        <div className={styles.empty}>검색어를 입력해 벨로그의 포스트를 찾아보세요.</div>
      )}
    </main>
  );
}
