import { useState } from 'react';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { AuthModal } from '@/components/common/AuthModal';
import { Header } from '@/components/common/Header';
import { useViewer, type Viewer } from '@/lib/currentViewer';
import { noIndexHead } from '@/lib/seo/geo';
import { unsubscribeNotifications } from '@/server/unsubscribe';
import styles from '@/features/auth/AuthPages.module.css';

const unsubscribe = createServerFn({ method: 'POST' })
  .validator((id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('Missing viewer');
    return id;
  })
  .handler(({ data }) => unsubscribeNotifications(data, getRequestHeader('cookie')));

const privateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

export const Route = createFileRoute('/unsubscribe')({
  beforeLoad: ({ location }) => {
    if (location.searchStr) throw redirect({ to: '/unsubscribe', search: {}, replace: true, headers: privateHeaders });
  },
  headers: () => privateHeaders,
  head: () => noIndexHead('댓글 알림 메일 수신 해제 - velog'),
  component: UnsubscribeRoute,
});

function UnsubscribeRoute() {
  const viewer = useViewer();
  return (
    <>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>댓글 알림 메일 수신 해제</h1>
        <UnsubscribeForm key={viewer?.id} viewer={viewer} />
      </main>
    </>
  );
}

function UnsubscribeForm({ viewer }: { viewer: Viewer | null | undefined }) {
  const navigate = useNavigate();
  const [login, setLogin] = useState(false);
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed' | 'changed' | 'already-off'>('idle');

  if (viewer === undefined || status === 'changed') {
    return (
      <>
        <p className={styles.centerDesc} role="alert">로그인 정보를 다시 확인해주세요.</p>
        <a className={styles.homeLink} href="/unsubscribe">새로고침</a>
      </>
    );
  }
  if (!viewer) {
    return (
      <>
        <p className={styles.centerDesc}>댓글과 답글 알림 메일을 받은 계정으로 로그인해주세요.</p>
        <button type="button" className={styles.submitBtn} onClick={() => setLogin(true)}>로그인하기</button>
        <AuthModal visible={login} onClose={() => setLogin(false)} />
      </>
    );
  }
  if (status === 'already-off') {
    return (
      <>
        <p className={styles.centerDesc} role="status">@{viewer.username} 계정은 이미 댓글 알림 메일을 받지 않고 있어요.</p>
        <Link className={styles.homeLink} to="/setting">이메일 수신 설정 보기</Link>
      </>
    );
  }

  const handleConfirm = async () => {
    if (status === 'pending') return;
    setStatus('pending');
    try {
      const result = await unsubscribe({ data: viewer.id });
      if (result === 'session-changed') return setStatus('changed');
      if (result === 'already-off') return setStatus('already-off');
      await navigate({ to: '/success', search: { type: 'unsubscribe_email' }, replace: true });
    } catch {
      setStatus('failed');
    }
  };
  return (
    <>
      <p className={styles.centerDesc}>
        <strong>@{viewer.username}</strong> 계정의 댓글과 답글 알림 메일을 끌까요?
        <br />벨로그 업데이트 소식 수신 설정은 그대로 유지돼요.
      </p>
      <button type="button" className={styles.submitBtn} onClick={handleConfirm} disabled={status === 'pending'}>
        {status === 'pending' ? '처리 중…' : '수신 해제'}
      </button>
      {status === 'failed' && <p role="alert" className={styles.error}>수신 해제에 실패했어요. 다시 시도해주세요.</p>}
    </>
  );
}
