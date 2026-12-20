import type { ReactElement } from 'react';
import type { PartialPost } from '@/lib/graphql/types';
import { PostCard, PostCardSkeleton } from './PostCard';
import styles from './PostCardGrid.module.css';

export type PostCardGridProps = {
  posts: Array<PartialPost | null | undefined>;
  sponsoredCard?: ReactElement | null;
  loading?: boolean;
  forHome?: boolean;
  forPost?: boolean;
  onPostClick?: () => void;
};

export function PostCardGrid({ posts, loading = false, forHome, forPost, onPostClick, sponsoredCard }: PostCardGridProps) {
  const cards = posts.map((post, index) =>
    post ? (
      <PostCard key={post.id} post={post} onPostClick={onPostClick} index={index} forHome={forHome} forPost={forPost} />
    ) : (
      <PostCardSkeleton key={`empty-${index}`} forHome={forHome} forPost={forPost} />
    ),
  );
  if (sponsoredCard) cards.splice(3, 0, sponsoredCard);

  return (
    <div className={styles.grid}>
      {cards}
      {loading
        ? Array.from({ length: 8 }, (_, index) => (
            <PostCardSkeleton key={`loading-${index}`} forHome={forHome} forPost={forPost} />
          ))
        : null}
    </div>
  );
}
