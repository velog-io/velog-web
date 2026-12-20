import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE, offsetPage } from '@/components/common/postPager';
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { FlatPostList } from '@/components/common/FlatPostList';
import type { PartialPost } from '@/lib/graphql/types';
import { searchPosts } from '@/lib/graphql/v3';
import styles from './SearchView.module.css';

export type SearchViewProps = {
  initialQuery: string;
  username?: string;
  initialCount: number;
  initialPosts: PartialPost[];
};

export function SearchView({
  initialQuery,
  username,
  initialCount,
  initialPosts,
}: SearchViewProps) {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState(initialQuery);
  const listKey = JSON.stringify([username, initialQuery]);
  const { posts, loading, pagination, total } = usePostPagination(
    listKey,
    offsetPage(initialPosts, 0, initialPosts.length, initialCount),
    async offset => {
      const page = await searchPosts({ keyword: initialQuery.trim(), username, offset, limit: POST_PAGE_SIZE });
      return offsetPage(page.posts, offset, page.posts.length, page.count);
    },
  );

  useEffect(() => setKeyword(initialQuery), [initialQuery]);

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
            총 <b>{(total ?? initialCount).toLocaleString()}개</b>의 포스트를 찾았습니다.
          </p>
          {posts.length === 0 ? (
            <div className={styles.empty}>검색 결과가 없습니다.</div>
          ) : (
            <>
              <FlatPostList key={listKey} posts={posts} loading={loading} hideUser={Boolean(username)} />
              {pagination}
            </>
          )}
        </>
      ) : (
        <div className={styles.empty}>검색어를 입력해 벨로그의 포스트를 찾아보세요.</div>
      )}
    </main>
  );
}
