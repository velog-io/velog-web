import { ChallengeRequiredError } from '@/lib/api/challenge';
import { useEffect, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useViewer } from '@/lib/currentViewer';
import { followUser, unfollowUser } from '@/lib/graphql/v3';
import { AuthModal } from './AuthModal';

export function useFollow(userId: string | undefined, initialFollowed: boolean, demo = false) {
  const viewer = useViewer();
  const router = useRouter();
  const [login, setLogin] = useState(false);
  const [change, setChange] = useState<{ followed: boolean; pending: boolean } | null>(null);
  const followed = change?.followed ?? initialFollowed;
  const canFollow = userId && userId !== viewer?.id && (demo || viewer !== undefined);

  useEffect(() => {
    setChange(null);
    setLogin(false);
  }, [viewer?.id, userId, initialFollowed]);

  async function toggle() {
    if (!canFollow || change?.pending) return;
    if (!demo && !viewer) {
      setLogin(true);
      return;
    }

    const next = { followed: !followed, pending: !demo };
    setChange(next);
    if (demo) return;
    try {
      const save = followed ? unfollowUser : followUser;
      if (!(await save(userId))) throw new Error('Follow request failed');
      // A preloaded profile or feed can still contain the old relationship.
      router.clearCache({
        filter: match => match.routeId === '/feed' || match.routeId.startsWith('/$username/'),
      });
      setChange(current => current === next ? { ...next, pending: false } : current);
    } catch (cause) {
      setChange(current => current === next ? change : current);
      if (cause instanceof ChallengeRequiredError) return;
      window.alert('팔로우 상태를 변경하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  return {
    followed,
    pending: !!change?.pending,
    onToggleFollow: canFollow ? toggle : undefined,
    loginModal: login ? <AuthModal visible onClose={() => setLogin(false)} /> : null,
  };
}

type FollowButtonProps = {
  userId: string;
  initialFollowed: boolean;
  className: string;
  activeClassName: string;
};

export function FollowButton({ userId, initialFollowed, className, activeClassName }: FollowButtonProps) {
  const { followed, pending, onToggleFollow, loginModal } = useFollow(userId, initialFollowed);
  if (!onToggleFollow) return null;
  return (
    <>
      <button
        type="button"
        className={followed ? `${className} ${activeClassName}` : className}
        disabled={pending}
        onClick={onToggleFollow}
      >
        {followed ? '팔로잉' : '팔로우'}
      </button>
      {loginModal}
    </>
  );
}
