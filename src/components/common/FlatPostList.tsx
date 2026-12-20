import { memo } from 'react';
import type { PartialPost } from '@/lib/graphql/types';
import { FlatPostCard } from './FlatPostCard';
import { PostSkeletonLines } from './PostCard';
import styles from './FlatPostCard.module.css';
import { VirtualPostList } from './VirtualPostList';

const MemoCard = memo(FlatPostCard);

type FlatPostListProps = { posts: PartialPost[]; hideUser: boolean; loading?: boolean };

export function FlatPostList({ posts, hideUser, loading = false }: FlatPostListProps) {
  return (
    <VirtualPostList
      count={posts.length}
      estimate={560}
      skeleton={loading && (
        <div className={styles.card} aria-hidden="true">
          <div className={styles.thumbnail} />
          <PostSkeletonLines />
        </div>
      )}
      renderItem={index => (
        <MemoCard key={posts[index].id} post={posts[index]} index={index} hideUser={hideUser} />
      )}
    />
  );
}
