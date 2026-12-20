import type { PartialPost } from '@/lib/graphql/types';
import { PostCard, PostCardSkeleton } from './PostCard';
import styles from './PostCardGrid.module.css';

export type PostCardGridProps = {
  posts: Array<PartialPost | null | undefined>;
  loading?: boolean;
  forHome?: boolean;
  forPost?: boolean;
  onPostClick?: () => void;
};

export function PostCardGrid({ posts, loading = false, forHome, forPost, onPostClick }: PostCardGridProps) {
  return (
    <div className={styles.grid}>
      {posts.map((post, index) =>
        post ? (
          <PostCard key={post.id} post={post} onPostClick={onPostClick} index={index} forHome={forHome} forPost={forPost} />
        ) : (
          <PostCardSkeleton key={`empty-${index}`} forHome={forHome} forPost={forPost} />
        ),
      )}
      {loading
        ? Array.from({ length: 8 }, (_, index) => (
            <PostCardSkeleton key={`loading-${index}`} forHome={forHome} forPost={forPost} />
          ))
        : null}
    </div>
  );
}
