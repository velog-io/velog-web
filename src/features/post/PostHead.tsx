import { optimizeImage } from '@/lib/optimizeImage';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import type { Post } from '@/lib/graphql/types';
import type { TocHeading } from '@/lib/markdown';
import { DisplayDate } from '@/components/common/DisplayDate';
import { MobileLikeShareButtons, PostLikeShareButtons, usePostLike } from './PostLikeShareButtons';
import { PostOwnerActions } from './PostOwnerActions';
import { PostSeriesInfo } from './PostSeriesInfo';
import { PostToc } from './PostToc';
import styles from './PostHead.module.css';

type PostHeadProps = {
  post: Post;
  headings: TocHeading[];
  renderedAt: string;
  followed: boolean;
  onToggleFollow?: () => void;
  followPending?: boolean;
  isAuthor?: boolean;
  hideLikeShare?: boolean;
};

export function PostHead({
  post,
  headings,
  renderedAt,
  followed,
  onToggleFollow,
  followPending,
  isAuthor = false,
  hideLikeShare = false,
}: PostHeadProps) {
  const like = usePostLike(post.id, post.likes, post.liked);
  const [followHover, setFollowHover] = useState(false);
  const showThumbnail = Boolean(post.thumbnail && !post.body.includes(post.thumbnail));
  const seriesPosts = post.series?.series_posts?.flatMap(({ post }) => post?.user?.username && post.url_slug ? [post] : []) ?? [];
  const displayName = post.user.profile.display_name || post.user.username;
  const followLabel = !followed ? '팔로우' : followHover ? '언팔로우' : '팔로잉';

  return (
    <header className={styles.head}>
      <div className={styles.inner}>
        <h1>{post.title}</h1>
        <div className={styles.sub}>
          <div className={styles.info}>
            <span className={styles.username}>
              <Link rel="author" to={`/@${post.user.username}/posts` as string}>{displayName}</Link>
            </span>
            <span className={styles.separator}>·</span>
            <DisplayDate value={post.released_at} renderedAt={renderedAt} />
            {post.is_private && (
              <>
                <span className={styles.separator}>·</span>
                <span className={styles.lock}>
                  <Lock size={14} strokeWidth={2.25} />
                  비공개
                </span>
              </>
            )}
          </div>
          {isAuthor && <PostOwnerActions key={post.id} postId={post.id} username={post.user.username} />}
          <div className={styles.subRight}>
            {!isAuthor && onToggleFollow && (
              <button
                type="button"
                className={followed ? styles.following : styles.follow}
                onClick={onToggleFollow}
                disabled={followPending}
                onMouseEnter={() => setFollowHover(true)}
                onMouseLeave={() => setFollowHover(false)}
              >
                {followLabel}
              </button>
            )}
            <MobileLikeShareButtons key={post.id} {...like} />
          </div>
        </div>
        {post.tags.length > 0 && (
          <div className={styles.tags}>
            {post.tags.map((tag) => (
              <Link rel="tag" key={tag} to="/tags/$tag" params={{ tag }} className={styles.tag}>
                {tag}
              </Link>
            ))}
          </div>
        )}
        <PostLikeShareButtons key={post.id} {...like} hideLikeShare={hideLikeShare} />
        <PostToc headings={headings} />
        {post.series && seriesPosts.length > 0 && (
          <PostSeriesInfo
            name={post.series.name}
            urlSlug={post.series.url_slug}
            username={post.user.username}
            postId={post.id}
            posts={seriesPosts}
          />
        )}
      </div>
      {showThumbnail && post.thumbnail && (
        <img
          className={styles.thumbnail}
          src={optimizeImage(post.thumbnail)}
          alt={post.title}
          width={768}
          height={432}
          loading="eager"
          fetchPriority="high"
          decoding="async"
        />
      )}
    </header>
  );
}
