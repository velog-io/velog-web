import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE, cursorPage } from '@/components/common/postPager';
import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { FlatPostList } from '@/components/common/FlatPostList';
import type { PartialPost } from '@/lib/graphql/types';
import { getUserPosts, type UserTagsResult } from '@/lib/graphql/v3';
import { VelogTags } from './VelogTags';
import styles from './VelogProfile.module.css';

export type VelogPostsViewProps = {
  username: string;
  selectedTag?: string;
  userTags: UserTagsResult;
  initialPosts: PartialPost[];
};

export function VelogPostsView({
  username,
  selectedTag,
  userTags,
  initialPosts,
}: VelogPostsViewProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const listKey = JSON.stringify([username, selectedTag]);
  const { posts, loading, pagination } = usePostPagination(
    listKey,
    cursorPage(initialPosts),
    async cursor => cursorPage(await getUserPosts({ username, tag: selectedTag, cursor, limit: POST_PAGE_SIZE })),
  );

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    void navigate({
      to: '/search',
      search: { q: query.trim(), username },
    });
  };

  const postCount = selectedTag
    ? userTags.tags.find(tag => tag.name === selectedTag)?.posts_count
    : userTags.posts_count;

  return (
    <div className={styles.postsWrap}>
      <form className={styles.searchBar} onSubmit={handleSearch}>
        <h2 className={styles.postCount}>글 <span>{postCount}</span></h2>
        <div className={styles.searchInputWrap}>
          <Search size={16} color="var(--text3)" />
          <input
            type="text"
            className={styles.searchInput}
            aria-label="이 블로그의 전체 글 검색"
            placeholder="이 블로그의 전체 글 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </form>

      <VelogTags key={listKey} username={username} selectedTag={selectedTag} userTags={userTags} />

      {posts.length === 0 ? (
        <div className={styles.empty}>작성된 포스트가 없습니다.</div>
      ) : (
        <>
          <FlatPostList key={listKey} posts={posts} loading={loading} hideUser />
          {pagination}
        </>
      )}
    </div>
  );
}
