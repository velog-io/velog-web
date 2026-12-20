import { useState } from 'react';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { STATS_ENABLED } from '@/features/stats/availability';
import { removePost } from '@/lib/graphql/post';
import styles from './PostHead.module.css';

export function PostOwnerActions({ postId, username }: { postId: string; username: string }) {
  const router = useRouter();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'idle' | 'confirm' | 'removing' | 'failed'>('idle');

  const remove = async () => {
    if (status !== 'confirm') return;
    setStatus('removing');
    try {
      if (await removePost(postId) !== true) return setStatus('failed');
    } catch {
      return setStatus('failed');
    }
    router.clearCache();
    void navigate({ to: '/$username/posts', params: { username: `@${username}` }, replace: true });
  };

  return (
    <div className={styles.ownerActions}>
      {STATS_ENABLED && <Link to="/post-stats/$postId" params={{ postId }}>통계</Link>}
      <Link to="/write" search={{ id: postId }} disabled={status === 'removing'}>수정</Link>
      <button type="button" disabled={status === 'removing'} onClick={() => setStatus('confirm')}>
        {status === 'removing' ? '삭제 중…' : '삭제'}
      </button>
      {status === 'failed' && <span role="alert">삭제 결과를 확인하지 못했습니다.</span>}
      <ConfirmModal
        visible={status === 'confirm'}
        title="포스트 삭제"
        message="이 포스트를 삭제하시겠습니까? 삭제한 글은 복구할 수 없습니다."
        confirmLabel="삭제"
        destructive
        onConfirm={remove}
        onCancel={() => setStatus('idle')}
      />
    </div>
  );
}
