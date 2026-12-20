import { Link } from '@tanstack/react-router';
import userThumbnail from '@/assets/user-thumbnail.png';
import type { PartialPost } from '@/lib/graphql/types';
import { DisplayDate } from '@/components/common/DisplayDate';
import styles from './PostCard.module.css';

export type PostCardProps = {
  post: PartialPost;
  index?: number;
  forHome?: boolean;
  forPost?: boolean;
  onPostClick?: () => void;
};

function LikeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M18 1l-6 4-6-4-6 5v7l12 10 12-10v-7z" />
    </svg>
  );
}

function cardClassName(forHome?: boolean, forPost?: boolean) {
  return [styles.card, forHome ? styles.home : '', forPost ? styles.post : ''].filter(Boolean).join(' ');
}

export function PostCard({ post, index = 0, forHome, forPost, onPostClick }: PostCardProps) {
  const username = post.user?.username ?? '';
  const displayName = post.user?.profile?.display_name || username;
  const postUrl = `/@${username}/${post.url_slug}`;
  const userUrl = `/@${username}/posts`;
  const rawDescription = post.short_description ?? '';
  const description = rawDescription.replace(/&#x3A;/g, ':');

  return (
    <article className={cardClassName(forHome, forPost)}>
      {post.thumbnail ? (
        <Link to={postUrl as string} onClick={onPostClick} className={styles.thumbnail} aria-label={post.title}>
          <img
            src={post.thumbnail}
            alt=""
            width={320}
            height={167}
            loading={index < 2 ? 'eager' : 'lazy'}
            fetchPriority={index === 0 ? 'high' : undefined}
            decoding="async"
          />
        </Link>
      ) : null}
      <div className={styles.content}>
        <Link to={postUrl as string} onClick={onPostClick} className={styles.titleLink}>
          <h2 className={styles.title}>{post.title}</h2>
          <div className={styles.descriptionWrap}>
            <p className={post.thumbnail ? `${styles.description} ${styles.clamp}` : styles.description}>
              {description}
              {rawDescription.length === 150 ? '...' : null}
            </p>
          </div>
        </Link>
        <div className={styles.subinfo}>
          <span><DisplayDate value={post.released_at} /></span>
          <span className={styles.separator}>·</span>
          <span>{post.comments_count}개의 댓글</span>
        </div>
      </div>
      <footer className={styles.footer}>
        <Link rel="author" to={userUrl as string} className={styles.user}>
          <img
            className={styles.avatar}
            src={post.user?.profile?.thumbnail || userThumbnail}
            alt={displayName}
            width={24}
            height={24}
            loading="lazy"
            decoding="async"
          />
          <span className={styles.by}>
            by <b>{displayName}</b>
          </span>
        </Link>
        <div className={styles.likes}>
          <LikeIcon />
          {post.likes}
        </div>
      </footer>
    </article>
  );
}

export function PostCardSkeleton({ forHome, forPost }: { forHome?: boolean; forPost?: boolean }) {
  return (
    <div className={cardClassName(forHome, forPost)} aria-hidden="true">
      <div className={styles.thumbnail}>
        <div className={styles.skeletonThumb} />
      </div>
      <div className={styles.content}>
        <div className={styles.skeletonLine} />
        <div className={styles.skeletonLine} />
        <div className={styles.skeletonLineShort} />
      </div>
      <div className={styles.footer}>
        <div className={styles.user}>
          <span className={styles.avatar} />
          <span className={styles.skeletonLineShort} />
        </div>
      </div>
    </div>
  );
}
