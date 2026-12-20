import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import type { PartialPost } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './FlatPostCard.module.css';

export type FlatPostCardProps = {
  post: PartialPost;
  index?: number;
  hideUser?: boolean;
};

function LikeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M18 1l-6 4-6-4-6 5v7l12 10 12-10v-7z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M17.625 9H16.5V6.81c0-2.47-1.969-4.522-4.44-4.56a4.514 4.514 0 0 0-4.56 4.5V9H6.375A1.88 1.88 0 0 0 4.5 10.875v9a1.88 1.88 0 0 0 1.875 1.875h11.25a1.88 1.88 0 0 0 1.875-1.875v-9A1.88 1.88 0 0 0 17.625 9zm-4.969 5.85v3.225a.672.672 0 0 1-.623.675.657.657 0 0 1-.69-.656V14.85a1.5 1.5 0 0 1-.838-1.486 1.5 1.5 0 1 1 2.152 1.486zM15.187 9H8.814V6.75c0-.848.332-1.645.937-2.25A3.16 3.16 0 0 1 12 3.562a3.16 3.16 0 0 1 2.25.938 3.16 3.16 0 0 1 .938 2.25V9z"
      />
    </svg>
  );
}

export function FlatPostCard({ post, index = 0, hideUser = false }: FlatPostCardProps) {
  const username = post.user?.username ?? '';
  const displayName = post.user?.profile?.display_name || username;
  const postUrl = `/@${username}/${post.url_slug}`;
  const userUrl = `/@${username}/posts`;

  return (
    <article className={styles.card}>
      {hideUser ? null : (
        <div className={styles.user}>
          <Link rel="author" to={userUrl as string}>
            <img
              className={styles.avatar}
              src={post.user?.profile?.thumbnail || userThumbnail}
              alt={displayName}
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
            />
          </Link>
          <Link rel="author" to={userUrl as string} className={styles.username}>
            {displayName}
          </Link>
        </div>
      )}
      {post.thumbnail ? (
        <Link to={postUrl as string} className={styles.thumbnail} aria-label={post.title}>
          <img
            src={post.thumbnail}
            alt=""
            width={768}
            height={402}
            loading={index === 0 ? 'eager' : 'lazy'}
            fetchPriority={index === 0 ? 'high' : undefined}
            decoding="async"
          />
        </Link>
      ) : null}
      <Link to={postUrl as string}>
        <h2 className={styles.title}>{post.title}</h2>
      </Link>
      <p className={styles.description}>{post.short_description}</p>
      <div className={styles.tags}>
        {(post.tags ?? []).map((tag) => (
          <Link key={tag} to="/tags/$tag" params={{ tag }} className={styles.tag}>
            {tag}
          </Link>
        ))}
      </div>
      <div className={styles.subinfo}>
        <span><DisplayDate value={post.released_at} /></span>
        <span className={styles.separator}>·</span>
        <span>{post.comments_count}개의 댓글</span>
        <span className={styles.separator}>·</span>
        <span className={styles.likes}>
          <LikeIcon />
          {post.likes}
        </span>
        {post.is_private ? (
          <>
            <span className={styles.separator}>·</span>
            <span className={styles.private}>
              <LockIcon />
              비공개
            </span>
          </>
        ) : null}
      </div>
    </article>
  );
}
