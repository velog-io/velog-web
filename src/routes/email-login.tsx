import { useQueryClient } from '@tanstack/react-query';
import { viewerKey } from '@/lib/currentViewer';
import { noIndexHead } from '@/lib/seo/geo';
import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import styles from '@/features/auth/AuthPages.module.css';
import { emailCodeLogin } from '@/lib/api/auth';

export const Route = createFileRoute('/email-login')({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code: typeof search.code === 'string' ? search.code : undefined,
  }),
  head: () => noIndexHead('이메일 로그인 - velog'),
  component: EmailLoginRoute,
});

function EmailLoginRoute() {
  const { code } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>(code ? 'loading' : 'idle');
  const [message, setMessage] = useState<string>(
    code ? '이메일 로그인 코드를 확인하고 있습니다...' : '로그인 코드가 필요합니다. 이메일의 로그인 링크를 통해 접속해주세요.',
  );

  useEffect(() => {
    if (!code) return;
    let active = true;
    emailCodeLogin(code)
      .then(() => {
        if (active) {
          void queryClient.invalidateQueries({ queryKey: viewerKey });
          void navigate({ to: '/', replace: true });
        }
      })
      .catch(() => {
        if (active) {
          setStatus('error');
          setMessage('잘못되었거나 만료된 로그인 링크입니다. 다시 로그인 이메일을 요청해주세요.');
        }
      });
    return () => {
      active = false;
    };
  }, [code, navigate, queryClient]);

  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>
          {status === 'loading' ? '로그인 중...' : '이메일 로그인'}
        </h1>
        <p className={styles.centerDesc}>{message}</p>
        <Link to="/" className={styles.homeLink}>
          홈으로 이동
        </Link>
      </main>
    </div>
  );
}
