import { noIndexHead } from '@/lib/seo/geo';
import { useEffect, useRef, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Header } from '@/components/common/Header';
import styles from '@/features/auth/AuthPages.module.css';
import { ChallengeRequiredError } from '@/lib/api/challenge';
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
  return <EmailChange key={code} code={code} />;
}

function EmailChange({ code }: { code?: string }) {
  const navigate = useNavigate();
  const request = useRef<ReturnType<typeof confirmChangeEmail> | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'challenge'>(code ? 'loading' : 'idle');
  const message = {
    idle: '유효한 이메일 변경 코드가 없습니다.',
    loading: '이메일 변경을 확정하고 있습니다...',
    challenge: '접속 인증 후 이메일 변경을 다시 시도해주세요.',
    error: '이메일 변경 링크가 만료되었거나 올바르지 않습니다.',
  }[status];

  useEffect(() => {
    if (!code || status !== 'loading') return;
    let active = true;
    request.current ??= confirmChangeEmail(code);
    request.current
      .then(() => {
        if (active) {
          void navigate({ to: '/success', search: { type: 'email_change' }, replace: true });
        }
      })
      .catch(cause => {
        if (active) setStatus(cause instanceof ChallengeRequiredError ? 'challenge' : 'error');
      });
    return () => {
      active = false;
    };
  }, [code, navigate, status]);

  return (
    <div>
      <Header />
      <main className={styles.centerBox}>
        <h1 className={styles.centerTitle}>
          {status === 'loading' ? '이메일 변경 처리 중...' : '이메일 변경'}
        </h1>
        <p className={styles.centerDesc}>{message}</p>
        {status === 'challenge' ? (
          <button className={styles.submitBtn} type="button" onClick={() => {
            request.current = null;
            setStatus('loading');
          }}>다시 시도</button>
        ) : <Link to="/" className={styles.homeLink}>홈으로 이동</Link>}
      </main>
    </div>
  );
}
