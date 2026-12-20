import { memo, type ReactElement, type RefObject } from 'react';
import type { PartialPost } from '@/lib/graphql/types';
import { PostCard, PostCardSkeleton } from './PostCard';
import { VirtualPostList, type ListMeasurements } from './VirtualPostList';
import styles from './PostCardGrid.module.css';

export type PostCardGridProps = {
  posts: Array<PartialPost | null | undefined>;
  sponsoredCard?: ReactElement | null;
  loading?: boolean;
  forHome?: boolean;
  forPost?: boolean;
  onPostClick?: () => void;
  initialMeasurements?: ListMeasurements;
  snapshotRef?: RefObject<(() => ListMeasurements) | null>;
};

const MemoCard = memo(PostCard);

export function PostCardGrid({
  posts, loading = false, forHome, forPost, onPostClick, sponsoredCard, initialMeasurements, snapshotRef,
}: PostCardGridProps) {
  const sponsor = sponsoredCard ? Math.min(3, posts.length) : undefined;
  return (
    <VirtualPostList
      grid
      className={styles.grid}
      rowClassName={forPost ? `${styles.row} ${styles.centered}` : styles.row}
      count={posts.length + (sponsoredCard ? 1 : 0)}
      skeleton={loading && <PostCardSkeleton forHome={forHome} forPost={forPost} />}
      pinnedIndex={sponsor}
      estimate={400}
      initialMeasurements={initialMeasurements}
      snapshotRef={snapshotRef}
      renderItem={slot => {
        if (slot === sponsor) return sponsoredCard;
        const index = sponsor !== undefined && slot > sponsor ? slot - 1 : slot;
        const post = posts[index];
        return post ? (
          <MemoCard key={post.id} post={post} onPostClick={onPostClick} index={index} forHome={forHome} forPost={forPost} />
        ) : null;
      }}
    />
  );
}
