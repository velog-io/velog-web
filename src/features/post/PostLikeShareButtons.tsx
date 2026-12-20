import { useCallback, useEffect, useRef, useState } from 'react';
import { LikeIcon, ShareIcon } from '@/components/common/PostIcons';
import { setPostLiked } from '@/lib/graphql/post';
import styles from './PostLikeShareButtons.module.css';

type PostLikeState = {
  liked: boolean;
  likes: number;
  toggle: () => void;
};

export function usePostLike(postId: string, initialLikes: number, initialLiked: boolean): PostLikeState {
  const [state, setState] = useState({ liked: initialLiked, likes: initialLikes });
  const pending = useRef<ReturnType<typeof setPostLiked> | null>(null);

  useEffect(() => {
    pending.current = null;
    setState({ liked: initialLiked, likes: initialLikes });
  }, [initialLiked, initialLikes, postId]);

  const toggle = useCallback(async () => {
    if (pending.current) return;

    const nextLiked = !state.liked;
    setState({ liked: nextLiked, likes: Math.max(0, state.likes + (nextLiked ? 1 : -1)) });

    if (postId.startsWith('demo-')) return;

    const request = setPostLiked(postId, nextLiked);
    pending.current = request;
    const result = await request.catch(() => state);
    if (pending.current !== request) return;
    pending.current = null;
    setState(result);
  }, [state, postId]);

  return { ...state, toggle };
}

type LikeButtonProps = PostLikeState;

type RailProps = LikeButtonProps & {
  hideLikeShare?: boolean;
};

export function MobileLikeShareButtons({ liked, likes, toggle }: LikeButtonProps) {
  return (
    <div className={styles.mobileActions}>
      <button
        type="button"
        className={liked ? styles.mobileLiked : styles.mobile}
        onClick={toggle}
        aria-pressed={liked}
        aria-label={`${liked ? '좋아요 취소' : '좋아요'} ${likes}`}
      >
        <LikeIcon />
        <span>{likes}</span>
      </button>
      <ShareButton compact />
    </div>
  );
}

async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    const input = document.createElement('textarea');
    input.value = url;
    input.readOnly = true;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    try {
      input.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      input.remove();
    }
  }
}

function ShareButton({ compact = false }: { compact?: boolean }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 1600);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const onShare = async () => {
    setFeedback('');
    const data = { title: document.title, url: window.location.href };
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        if (!navigator.canShare || navigator.canShare(data)) {
          await navigator.share(data);
          return;
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    setFeedback(await copyUrl(data.url) ? '복사됨' : '복사 실패');
  };

  return (
    <div className={styles.share}>
      <button
        type="button"
        className={compact ? styles.mobileShare : styles.circle}
        onClick={onShare}
        aria-label={compact ? '공유하기' : '링크 복사'}
      >
        <ShareIcon size={compact ? 14 : 20} />
      </button>
      {feedback && <span className={styles.feedback} role="status">{feedback}</span>}
    </div>
  );
}

export function PostLikeShareButtons({ liked, likes, toggle, hideLikeShare = false }: RailProps) {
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
          <LikeIcon size={24} />
        </button>
        <div className={styles.count}>{likes}</div>
        <ShareButton />
      </div>
    </div>
  );
}
