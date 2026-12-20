import { noIndexHead } from '@/lib/seo/geo';
import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import styles from '@/features/auth/AuthPages.module.css';
import { confirmChangeEmail } from '@/lib/graphql/v3';

export const Route = createFileRoute('/email-change')({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code: typeof search.code === 'string' ? search.code : undefined,
  }),
  head: () => noIndexHead('이메일 변경 - velog'),
  component: EmailChangeRoute,
});

function EmailChangeRoute() {
  const { code } = Route.useSearch();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>(code ? 'loading' : 'idle');
  const [message, setMessage] = useState<string>(
    code ? '이메일 변경을 확정하고 있습니다...' : '유효한 이메일 변경 코드가 없습니다.',
  );

  useEffect(() => {
    if (!code) return;
    let active = true;
    confirmChangeEmail(code)
      .then(() => {
        if (active) {
          void navigate({ to: '/success', search: { type: 'email_change' }, replace: true });
        }
      })
      .catch(() => {
        if (active) {
          setStatus('error');
          setMessage('이메일 변경 링크가 만료되었거나 올바르지 않습니다.');
        }
      });
    return () => {
      active = false;
    };
  }, [code, navigate]);

  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>
          {status === 'loading' ? '이메일 변경 처리 중...' : '이메일 변경'}
        </h1>
        <p className={styles.centerDesc}>{message}</p>
        <Link to="/" className={styles.homeLink}>
          홈으로 이동
        </Link>
      </main>
    </div>
  );
}
