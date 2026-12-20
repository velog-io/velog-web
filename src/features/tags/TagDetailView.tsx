import { optimizeImage } from '@/lib/optimizeImage';
import { usePostPagination } from '@/components/common/PostPagination';
import { POST_PAGE_SIZE } from '@/components/common/postPager';
import { PostCardGrid } from '@/components/common/PostCardGrid';
import { getCachedTagPosts } from '@/lib/api/cachedApi';
import type { PartialPost, Tag } from '@/lib/graphql/types';
import styles from './TagsView.module.css';

export type TagDetailViewProps = {
  tagName: string;
  tagInfo: Tag | null;
  count: number;
  nextCursor: string | null;
  initialPosts: PartialPost[];
};

export function TagDetailView({ tagName, tagInfo, count, nextCursor, initialPosts }: TagDetailViewProps) {
  const { posts, loading, pagination } = usePostPagination<string>(
    tagName,
    { posts: initialPosts, next: nextCursor },
    async cursor => {
      const page = await getCachedTagPosts({ tag: tagName, cursor, limit: POST_PAGE_SIZE });
      return { posts: page.posts, next: page.nextCursor };
    },
  );

  return (
    <main className={styles.detailMain}>
      <header className={styles.detailHeader}>
        {tagInfo?.thumbnail && (
          <img src={optimizeImage(tagInfo.thumbnail)} alt={tagName} className={styles.detailThumb} />
        )}
        <h1 className={styles.detailTitle}># {tagInfo?.name || tagName}</h1>
        {tagInfo?.description && <p className={styles.detailDesc}>{tagInfo.description}</p>}
        <div className={styles.detailCount}>총 {count.toLocaleString('ko-KR')}개의 포스트</div>
      </header>

      {posts.length === 0 ? (
        <div className={styles.empty}>이 태그로 작성된 포스트가 없습니다.</div>
      ) : (
        <>
          <PostCardGrid posts={posts} loading={loading} forHome />
          {pagination}
        </>
      )}
    </main>
  );
}
