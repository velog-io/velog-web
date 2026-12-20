import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { LinkedPost, LinkedPosts } from '@/lib/graphql/types';
import styles from './LinkedPostList.module.css';

type LinkedPostListProps = {
  linkedPosts: LinkedPosts;
};

function LinkedCard({ post, direction }: { post: LinkedPost; direction: 'previous' | 'next' }) {
  const next = direction === 'next';
  return (
    <Link
      to="/$username/$urlSlug" params={{ username: `@${post.user.username}`, urlSlug: post.url_slug }}
      className={next ? styles.cardNext : styles.card}
    >
      <span className={styles.icon} aria-hidden="true">
        {next ? <ArrowRight size={20} /> : <ArrowLeft size={20} />}
      </span>
      <span className={styles.text}>
        <span className={styles.label}>{next ? '다음 포스트' : '이전 포스트'}</span>
        <strong>{post.title}</strong>
      </span>
    </Link>
  );
}

export function LinkedPostList({ linkedPosts }: LinkedPostListProps) {
  if (!linkedPosts.previous && !linkedPosts.next) return null;

  return (
    <nav className={styles.list} aria-label="연관 포스트">
      <div className={styles.slot}>
        {linkedPosts.previous && <LinkedCard post={linkedPosts.previous} direction="previous" />}
      </div>
      <div className={styles.slot}>
        {linkedPosts.next && <LinkedCard post={linkedPosts.next} direction="next" />}
      </div>
    </nav>
  );
}
