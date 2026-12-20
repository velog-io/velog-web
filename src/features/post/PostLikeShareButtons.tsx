import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Share2 } from 'lucide-react';
import { graphqlFetch } from '@/lib/graphql/client';
import { LIKE_POST, UNLIKE_POST } from '@/lib/graphql/post';
import styles from './PostLikeShareButtons.module.css';

type PostLikeState = {
  liked: boolean;
  likes: number;
  toggle: () => void;
};

export function usePostLike(postId: string, initialLikes: number, initialLiked: boolean): PostLikeState {
  const [liked, setLiked] = useState(initialLiked);
  const [likes, setLikes] = useState(initialLikes);
  const pending = useRef(false);

  useEffect(() => {
    setLiked(initialLiked);
    setLikes(initialLikes);
  }, [initialLiked, initialLikes, postId]);

  const toggle = useCallback(() => {
    if (pending.current) return;

    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikes((count) => Math.max(0, count + (nextLiked ? 1 : -1)));

    if (postId.startsWith('demo-')) return;

    pending.current = true;
    void graphqlFetch({
      endpoint: 'v2',
      query: nextLiked ? LIKE_POST : UNLIKE_POST,
      variables: { id: postId },
    })
      .catch(() => {
        setLiked(!nextLiked);
        setLikes((count) => Math.max(0, count + (nextLiked ? -1 : 1)));
      })
      .finally(() => {
        pending.current = false;
      });
  }, [liked, postId]);

  return { liked, likes, toggle };
}

type LikeButtonProps = PostLikeState;

type RailProps = LikeButtonProps & {
  hideLikeShare?: boolean;
};

export function MobileLikeButton({ liked, likes, toggle }: LikeButtonProps) {
  return (
    <button
      type="button"
      className={liked ? styles.mobileLiked : styles.mobile}
      onClick={toggle}
      aria-pressed={liked}
      aria-label={`${liked ? '좋아요 취소' : '좋아요'} ${likes}`}
    >
      <Heart size={12} strokeWidth={2} fill={liked ? 'currentColor' : 'none'} />
      <span>{likes}</span>
    </button>
  );
}

async function copyUrl() {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const input = document.createElement('textarea');
    input.value = url;
    input.setAttribute('readonly', 'true');
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
  }
}

export function PostLikeShareButtons({ liked, likes, toggle, hideLikeShare = false }: RailProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  const onShare = () => {
    void copyUrl().then(() => {
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    });
  };

  if (hideLikeShare) return null;

  return (
    <div className={styles.rail}>
      <div className={styles.pill}>
        <button
          type="button"
          className={liked ? styles.circleActive : styles.circle}
          onClick={toggle}
          aria-pressed={liked}
          aria-label={liked ? '좋아요 취소' : '좋아요'}
        >
          <Heart size={24} strokeWidth={1.75} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <div className={styles.count}>{likes}</div>
        <button type="button" className={styles.circle} onClick={onShare} aria-label="링크 복사">
          <Share2 className={styles.shareIcon} size={20} strokeWidth={1.75} />
        </button>
        {copied && (
          <span className={styles.feedback} role="status">
            복사됨
          </span>
        )}
      </div>
    </div>
  );
}
